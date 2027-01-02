import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import IResourceMeta from '@stag-org/unblocked-specification/agent/net/IResourceMeta';
import { IChallengeDetector, IChallengeOutcome, IChallengeResult, IDetectedChallenge } from '@stag-org/unblocked-specification/agent/browser/IChallenge';
import type Tab from '../Tab';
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
export type IChallengeHandler = (challenge: IActiveChallenge, tab: Tab) => Promise<IChallengeOutcome | void> | IChallengeOutcome | void;
/**
 * Recognises challenge pages in a tab (interstitials such as Cloudflare's "Just a moment...", and widgets such as
 * Turnstile), and waits them out: interstitials clear by themselves when the browser passes, and a widget's checkbox
 * is clicked once with human-emulated input. Hero solves no puzzles; Core.onChallenge can hand a challenge to the
 * caller's own code.
 */
export default class TabChallenges {
    private readonly tab;
    private readonly getDetectors;
    private readonly getHandler;
    active: IActiveChallenge | null;
    readonly results: IChallengeResult[];
    private lastMainDocument?;
    private readonly logger;
    private isWaiting;
    constructor(tab: Tab, getDetectors: () => IChallengeDetector[], getHandler: () => IChallengeHandler | undefined, logger: IBoundLog);
    get lastDocument(): IResourceMeta | undefined;
    /** Called for each resource the tab loads (from the MITM). Documents can start or end a challenge. */
    onResource(resource: IResourceMeta): Promise<void>;
    /** Runs the detectors on the tab as it is now. Starts tracking a new challenge (and emits it) if one matches. */
    detect(): Promise<IActiveChallenge | null>;
    /**
     * Waits for the tab's challenge to clear. Resolves with null when the tab has no challenge. Never retries: a
     * widget is clicked at most once, and a challenge that doesn't clear in time reports failed (if Hero clicked)
     * or timeout.
     */
    waitForChallenge(options?: IWaitForChallengeOptions): Promise<IChallengeResult | null>;
    private runWait;
    private waitForHandler;
    private detectAfterLoad;
    private resolve;
    private isCleared;
    /**
     * Clicks the widget's checkbox once, through the human emulator. The checkbox usually sits in a closed shadow
     * root inside a cross-origin frame: Chrome describes the frame's whole tree (closed roots included) without
     * Hero touching the page, and the click goes to the checkbox's position on screen.
     */
    private clickWidget;
    private getDetectionInput;
}
