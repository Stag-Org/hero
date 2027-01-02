import { CanceledPromiseError } from '@stag-org/commons/interfaces/IPendingWaitEvent';
import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import IResourceMeta from '@stag-org/unblocked-specification/agent/net/IResourceMeta';
import {
  IChallengeDetectionInput,
  IChallengeDetector,
  IChallengeOutcome,
  IChallengeResult,
  IDetectedChallenge,
} from '@stag-org/unblocked-specification/agent/browser/IChallenge';
import { LoadStatus } from '@stag-org/unblocked-specification/agent/browser/Location';
import type Frame from '@stag-org/unblocked-agent/lib/Frame';
import { ISOLATED_WORLD } from '@stag-org/unblocked-agent/lib/FramesManager';
import type Tab from '../Tab';
import challengeSignals from './challengeSignals';

const maxBodyChars = 64 * 1024;
const pollMs = 250;
const maxLoadWaitMs = 10e3;

export interface IActiveChallenge extends IDetectedChallenge {
  url: string;
  detectedAt: number;
  /** id of the main document resource that was the challenge (interstitials) */
  documentResourceId?: number;
  /** where the widget's checkbox was at the last poll: Hero clicks only once it stops moving */
  lastCheckboxPoint?: string;
}

export interface IWaitForChallengeOptions {
  /** How long to wait for a challenge to clear. Defaults to 30 seconds. */
  timeoutMs?: number;
}

/**
 * A caller's own handling for a challenge (eg, an outside solving service). Return an outcome to end Hero's
 * handling, or nothing to let Hero continue (wait, and click a widget's checkbox once).
 */
export type IChallengeHandler = (
  challenge: IActiveChallenge,
  tab: Tab,
) => Promise<IChallengeOutcome | void> | IChallengeOutcome | void;

/**
 * Recognises challenge pages in a tab (interstitials such as Cloudflare's "Just a moment...", and widgets such as
 * Turnstile), and waits them out: interstitials clear by themselves when the browser passes, and a widget's checkbox
 * is clicked once with human-emulated input. Hero solves no puzzles; Core.onChallenge can hand a challenge to the
 * caller's own code.
 */
export default class TabChallenges {
  public active: IActiveChallenge | null = null;
  public readonly results: IChallengeResult[] = [];

  private lastMainDocument?: IResourceMeta;
  private readonly logger: IBoundLog;
  private isWaiting: Promise<IChallengeResult | null> | null = null;

  constructor(
    private readonly tab: Tab,
    private readonly getDetectors: () => IChallengeDetector[],
    private readonly getHandler: () => IChallengeHandler | undefined,
    logger: IBoundLog,
  ) {
    this.logger = logger.createChild(module);
  }

  public get lastDocument(): IResourceMeta | undefined {
    return this.lastMainDocument;
  }

  /** Called for each resource the tab loads (from the MITM). Documents can start or end a challenge. */
  public async onResource(resource: IResourceMeta): Promise<void> {
    if (resource.type !== 'Document' || !resource.response?.statusCode) return;
    const isMainFrame = !resource.frameId || resource.frameId === this.tab.mainFrameId;
    let unattended: IActiveChallenge | null = null;
    if (isMainFrame) {
      if (resource.isRedirect) return;
      // An unattended challenge belongs to the document that produced it.
      if (!this.isWaiting && this.lastMainDocument && this.lastMainDocument.id !== resource.id) {
        unattended = this.active;
      }
      this.lastMainDocument = resource;
    }
    try {
      if (unattended) {
        // an interstitial clears by loading the real page; a document of another site means the page was left
        if (unattended.kind === 'interstitial' && isSameHost(unattended.url, resource.url)) {
          if (await this.isCleared(unattended)) this.resolve(unattended, 'passed', false, 'hero');
          return;
        }
        this.resolve(unattended, 'failed', false, 'hero');
      }
      await this.detect();
    } catch (error) {
      if (!(error instanceof CanceledPromiseError)) {
        this.logger.info('Challenges.detectError', { error });
      }
    }
  }

  /** Runs the detectors on the tab as it is now. Starts tracking a new challenge (and emits it) if one matches. */
  public async detect(): Promise<IActiveChallenge | null> {
    if (this.tab.isClosing) return null;
    const input = await this.getDetectionInput();
    if (this.tab.isClosing) return null;
    for (const detector of this.getDetectors()) {
      let detected: IDetectedChallenge | null;
      try {
        detected = detector.detect(input);
      } catch (error) {
        this.logger.warn('Challenges.detectorError', { detector: detector.id, error });
        continue;
      }
      if (!detected) continue;
      if (
        this.active &&
        this.active.vendor === detected.vendor &&
        this.active.kind === detected.kind &&
        this.active.frameId === detected.frameId
      ) {
        return this.active;
      }
      if (this.active) {
        // A subframe on the successful replacement document has a separate
        // lifetime from the previous main-document result.
        const status = this.lastMainDocument?.response?.statusCode ?? 0;
        const replacedDocument =
          this.active.kind === 'interstitial' &&
          detected.kind === 'widget' &&
          this.active.documentResourceId !== this.lastMainDocument?.id &&
          status >= 200 &&
          status < 300;
        this.resolve(this.active, replacedDocument ? 'passed' : 'failed', false, 'hero');
      }
      this.active = {
        ...detected,
        url: input.document?.url ?? this.tab.url,
        detectedAt: Math.max(Date.now(), (this.results.at(-1)?.detectedAt ?? 0) + 1),
        documentResourceId:
          detected.kind === 'interstitial' ? this.lastMainDocument?.id : undefined,
      };
      this.tab.session.db.challenges.insertDetected(
        this.tab.id,
        this.active,
        this.tab.session.commands.lastId,
        this.active.detectedAt,
      );
      this.logger.info('Challenges.detected', { challenge: this.active });
      this.tab.emit('challenge', { ...this.active });
      return this.active;
    }
    return null;
  }

  /**
   * Waits for the tab's challenge to clear. Resolves with null when the tab has no challenge. Never retries: a
   * widget is clicked at most once, and a challenge that doesn't clear in time reports failed (if Hero clicked)
   * or timeout.
   */
  public waitForChallenge(
    options: IWaitForChallengeOptions = {},
  ): Promise<IChallengeResult | null> {
    this.isWaiting ??= this.runWait(options).finally(() => (this.isWaiting = null));
    return this.isWaiting;
  }

  private async runWait(options: IWaitForChallengeOptions): Promise<IChallengeResult | null> {
    const timeoutMs = options.timeoutMs ?? 30e3;
    const deadline = Date.now() + timeoutMs;
    let challenge = this.active ?? (await this.detect());
    if (!challenge) {
      // a widget's frame may not have committed its url yet: look again once the page (frames included) has loaded
      challenge = await this.detectAfterLoad(Math.min(deadline - Date.now(), maxLoadWaitMs));
      if (!challenge) return null;
    }

    let handledBy: IChallengeResult['handledBy'] = 'hero';
    const handler = this.getHandler();
    if (handler) {
      handledBy = 'handler';
      const outcome = await this.waitForHandler(handler, challenge, deadline);
      if (this.tab.isClosing) throw new CanceledPromiseError('The tab is closing');
      if (this.active !== challenge)
        return this.results.find(x => x.detectedAt === challenge.detectedAt) ?? null;
      if (outcome) return this.resolve(challenge, outcome, false, handledBy);
    }

    let didClick = false;
    while (Date.now() < deadline) {
      if (this.tab.isClosing) throw new CanceledPromiseError('The tab is closing');
      if (this.active !== challenge) {
        // resolved by a navigation (or replaced by another challenge)
        return this.results.find(x => x.detectedAt === challenge.detectedAt) ?? null;
      }
      if (await this.isCleared(challenge)) {
        return this.resolve(challenge, 'passed', didClick, handledBy);
      }
      if (challenge.kind === 'widget' && !didClick) {
        didClick = await this.clickWidget(challenge);
      }
      await new Promise(resolve => setTimeout(resolve, pollMs));
    }
    if (this.active === challenge && (await this.isCleared(challenge))) {
      return this.resolve(challenge, 'passed', didClick, handledBy);
    }
    return this.resolve(challenge, didClick ? 'failed' : 'timeout', didClick, handledBy);
  }

  private async waitForHandler(
    handler: IChallengeHandler,
    challenge: IActiveChallenge,
    deadline: number,
  ): Promise<IChallengeOutcome | void> {
    if (this.tab.isClosing) throw new CanceledPromiseError('The tab is closing');
    const remaining = deadline - Date.now();
    if (remaining <= 0) return 'timeout';
    let timer: NodeJS.Timeout | undefined;
    let cancel: () => void;
    const limit = new Promise<IChallengeOutcome>((resolve, reject) => {
      cancel = () => reject(new CanceledPromiseError('The tab is closing'));
      this.tab.once('close', cancel);
      timer = setTimeout(() => resolve('timeout'), remaining);
    });
    try {
      return await Promise.race([handler({ ...challenge }, this.tab), limit]);
    } finally {
      clearTimeout(timer);
      this.tab.off('close', cancel!);
    }
  }

  private async detectAfterLoad(timeoutMs: number): Promise<IActiveChallenge | null> {
    if (timeoutMs <= 0) return null;
    try {
      await this.tab.waitForLoad(LoadStatus.AllContentLoaded, { timeoutMs });
    } catch (error) {
      if (this.tab.isClosing) throw error;
      // not loaded in time: decide on what is there now
    }
    return this.active ?? (await this.detect());
  }

  private resolve(
    challenge: IActiveChallenge,
    outcome: IChallengeOutcome,
    didClick: boolean,
    handledBy: IChallengeResult['handledBy'],
  ): IChallengeResult {
    if (this.tab.isClosing) throw new CanceledPromiseError('The tab is closing');
    const existing = this.results.find(x => x.detectedAt === challenge.detectedAt);
    if (existing) return existing;
    const now = Date.now();
    const result: IChallengeResult = {
      vendor: challenge.vendor,
      kind: challenge.kind,
      outcome,
      url: challenge.url,
      detectedAt: challenge.detectedAt,
      durationMs: now - challenge.detectedAt,
      didClick,
      handledBy,
    };
    this.results.push(result);
    if (this.active === challenge) this.active = null;
    this.tab.session.db.challenges.insertResolved(
      this.tab.id,
      result,
      challenge.frameId,
      this.tab.session.commands.lastId,
      now,
    );
    this.logger.info('Challenges.resolved', { result });
    this.tab.emit('challenge-resolved', { ...result });
    return result;
  }

  private async isCleared(challenge: IActiveChallenge): Promise<boolean> {
    if (challenge.kind === 'interstitial') {
      // a new main document that is not a challenge
      const document = this.lastMainDocument;
      if (!document || document.id === challenge.documentResourceId) return false;
      const current = await this.detect();
      return !current || current.kind !== 'interstitial';
    }

    // a widget fills a response field in the page that embeds it
    const selectors = [
      ...(challengeSignals[challenge.vendor]?.widgetResponseSelectors ?? []),
      ...Object.values(challengeSignals).flatMap(x => x.widgetResponseSelectors),
    ];
    const frames = [this.tab.mainFrameEnvironment];
    const widgetFrame =
      challenge.frameId !== undefined
        ? this.tab.frameEnvironmentsById.get(challenge.frameId)
        : undefined;
    if (widgetFrame?.parentFrame && widgetFrame.parentFrame !== frames[0]) {
      frames.push(widgetFrame.parentFrame);
    }
    for (const frame of frames) {
      try {
        const isFilled = await frame.frame.evaluate<boolean>(
          `(() => {
            const selectors = ${JSON.stringify([...new Set(selectors)])};
            return selectors.some(s => [...document.querySelectorAll(s)].some(x => !!x.value));
          })()`,
          { isolateFromWebPageEnvironment: true },
        );
        if (isFilled) return true;
      } catch {
        // navigating
      }
    }
    // the page navigated to a document without the widget
    const current = await this.detect();
    return !current;
  }

  /**
   * Clicks the widget's checkbox once, through the human emulator. The checkbox usually sits in a closed shadow
   * root inside a cross-origin frame: Chrome describes the frame's whole tree (closed roots included) without
   * Hero touching the page, and the click goes to the checkbox's position on screen.
   */
  private async clickWidget(challenge: IActiveChallenge): Promise<boolean> {
    if (challenge.frameId === undefined) return false;
    const frameEnvironment = this.tab.frameEnvironmentsById.get(challenge.frameId);
    if (!frameEnvironment?.isAttached) return false;
    const frame = frameEnvironment.frame;
    try {
      const backendNodeId = await findCheckbox(frame);
      if (!backendNodeId) return false;
      const session = frame.devtoolsSession;
      await session.send('DOM.scrollIntoViewIfNeeded', { backendNodeId });
      const { quads } = await session.send('DOM.getContentQuads', { backendNodeId });
      if (!quads?.length) return false;
      const quad = quads[0];
      // quads of a same-process frame are already in main-frame coordinates; an out-of-process frame reports
      // them relative to its own viewport
      const offset =
        session === this.tab.page.devtoolsSession
          ? { x: 0, y: 0 }
          : await frame.getContainerOffset();
      const x = offset.x + (quad[0] + quad[2] + quad[4] + quad[6]) / 4;
      const y = offset.y + (quad[1] + quad[3] + quad[5] + quad[7]) / 4;
      // a widget still rendering (or a page still laying out) can move the checkbox, and a frame that isn't
      // painted yet drops input: wait for the same position on two polls in a row
      const point = `${Math.round(x)},${Math.round(y)},${Math.round(quad[4] - quad[0])}`;
      if (challenge.lastCheckboxPoint !== point) {
        challenge.lastCheckboxPoint = point;
        return false;
      }
      this.logger.info('Challenges.clickWidget', { vendor: challenge.vendor, x, y });
      await this.tab.mainFrameEnvironment.interact([
        { command: 'click', mousePosition: [Math.round(x), Math.round(y)] },
      ]);
      return true;
    } catch (error) {
      if (!(error instanceof CanceledPromiseError)) {
        this.logger.info('Challenges.clickWidgetError', { error });
      }
      return false;
    }
  }

  private async getDetectionInput(): Promise<IChallengeDetectionInput> {
    const document = this.lastMainDocument;
    let body = '';
    if (document?.id) {
      try {
        const buffer = await this.tab.session.db.resources.getResourceBodyById(document.id, true);
        body = buffer?.subarray(0, maxBodyChars).toString('utf8') ?? '';
      } catch {
        body = '';
      }
    }
    const frames: IChallengeDetectionInput['frames'] = [];
    for (const frame of this.tab.frameEnvironmentsById.values()) {
      if (!frame.isAttached) continue;
      frames.push({ frameId: frame.id, parentFrameId: frame.parentId, url: frame.url });
    }
    // onResource only keeps documents that have a response status
    const response = document?.response;
    return {
      document:
        document && response?.statusCode
          ? {
              url: document.url,
              statusCode: response.statusCode,
              headers: response.headers ?? {},
              body,
            }
          : null,
      frames,
    };
  }
}

function isSameHost(url: string, otherUrl: string): boolean {
  return (
    URL.canParse(url) && URL.canParse(otherUrl) && new URL(url).host === new URL(otherUrl).host
  );
}

/** The backend node id of the first checkbox in a frame, looking inside closed shadow roots too. */
async function findCheckbox(frame: Frame): Promise<number | undefined> {
  const session = frame.devtoolsSession;
  // read the document from Hero's isolated world, where the page can't intercept it
  const { executionContextId } = await session.send('Page.createIsolatedWorld', {
    frameId: frame.id,
    worldName: ISOLATED_WORLD,
    // param is misspelled in protocol
    grantUniveralAccess: true,
  });
  const { result } = await session.send('Runtime.evaluate', {
    expression: 'document.documentElement',
    contextId: executionContextId,
    objectGroup: 'hero-challenges',
  });
  if (!result?.objectId) return;
  try {
    const { node } = await session.send('DOM.describeNode', {
      objectId: result.objectId,
      depth: -1,
      pierce: true,
    });
    const queue = [node];
    for (let next = queue.shift(); next; next = queue.shift()) {
      if (
        next.nodeName === 'INPUT' &&
        /^checkbox$/i.test(getAttribute(next.attributes, 'type') ?? '')
      ) {
        return next.backendNodeId;
      }
      queue.push(...(next.shadowRoots ?? []), ...(next.children ?? []));
      if (next.contentDocument) queue.push(next.contentDocument);
    }
  } finally {
    session
      .send('Runtime.releaseObjectGroup', { objectGroup: 'hero-challenges' })
      .catch(() => null);
  }
}

function getAttribute(attributes: string[] | undefined, name: string): string | undefined {
  if (!attributes) return;
  for (let i = 0; i < attributes.length; i += 2) {
    if (attributes[i].toLowerCase() === name) return attributes[i + 1];
  }
}
