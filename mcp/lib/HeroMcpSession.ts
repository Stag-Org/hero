import { BlockList, isIP } from 'net';
import { domainToASCII } from 'url';
import Hero, {
  ConnectionToHeroCore,
  IHeroCreateOptions,
  ISuperElement,
  KeyboardKey,
  Tab,
} from '@stag-org/hero';
import TransportBridge from '@stag-org/net/lib/TransportBridge';
import type HeroCore from '@stag-org/hero-core';
import { InternalPropertiesSymbol } from '@stag-org/hero/lib/internal';
import AwaitedPath from '@stag-org/awaited-dom/base/AwaitedPath';
import { createSuperElement } from '@stag-org/awaited-dom/impl/create';
import { ISnapshotResult, snapshotScript } from './snapshotScript';
import { IPageHtml, pageHtmlScript, pageToMarkdown } from './markdown';

export interface IHeroMcpOptions {
  /** Options for the Hero session (proxy, locale, user profile, connectionToCore...). Set by the operator only. */
  heroOptions?: IHeroCreateOptions;
  /**
   * Creates the session. Defaults to `new Hero(heroOptions)`, connected to a Core started in this process unless
   * heroOptions has a connectionToCore.
   */
  createHero?: (options: IHeroCreateOptions) => Hero;
  /** Hosts the agent may open. A host matches itself and its subdomains. Empty: any host not denied. */
  allowDomains?: string[];
  /** Hosts the agent may never open, also when a page navigates there. */
  denyDomains?: string[];
  /**
   * Whether the agent may open loopback, private, link-local and cloud metadata addresses (127.0.0.1, 10.0.0.0/8,
   * 169.254.169.254, fd00::/8...) and local names (localhost, *.internal, names without a dot). Default true, except
   * over the HTTP transport (startHttpServer), where it's false.
   */
  allowPrivateNetwork?: boolean;
  /** Pages (top-level documents) one session may load. Default: no limit. */
  maxPages?: number;
  /** Characters a snapshot may return. Default 15000. */
  maxSnapshotChars?: number;
  /** Characters read_markdown may return. Default 40000. */
  maxMarkdownChars?: number;
  /** Adds an `evaluate` tool that runs JavaScript in Hero's isolated world. Off by default. */
  allowJavaScript?: boolean;
  /** Milliseconds to wait for a navigation. Default 30000. */
  timeoutMs?: number;
  /** Capacity of the local Core, set by its first connection. */
  maxConcurrentClientCount?: number;
}

export class ToolError extends Error {}

let localCore: HeroCore | undefined;
const clients = new Set<ConnectionToHeroCore>();
async function releaseLocalClient(client?: ConnectionToHeroCore): Promise<void> {
  if (!client || !clients.delete(client)) return;
  const retired = clients.size ? undefined : localCore;
  if (retired) localCore = undefined;
  try {
    await client.disconnect();
  } finally {
    await retired?.close();
  }
}

/** A connection to a Hero Core in this process, started on first use (when no connectionToCore is set). */
function connectToLocalCore(maxConcurrentClientCount?: number): ConnectionToHeroCore {
  if (!localCore) {
    const Core: typeof HeroCore = require('@stag-org/hero-core').default;
    localCore = new Core({ maxConcurrentClientCount });
  }
  const bridge = new TransportBridge();
  // trusted: the session's options are the operator's heroOptions. No tool passes session options or a sessionId.
  localCore.addConnection(bridge.transportToClient, { trusted: true });
  const client = new ConnectionToHeroCore(bridge.transportToCore);
  clients.add(client);
  return client;
}

/** One Hero session driven by one MCP session. Created when the first tool needs a browser. */
export default class HeroMcpSession {
  public pagesLoaded = 0;
  private readonly reservations = new Set<symbol>();
  private lastRef = 0;
  private refDocument?: { tab: Tab; timeOrigin: number; offset: number; nodeIds: Set<number> };
  private documents = new WeakMap<Tab, number>();
  private hero: Hero | null = null;
  private localClient?: ConnectionToHeroCore;
  private heroPromise: Promise<Hero> | null = null;
  private readonly timeoutMs: number;

  constructor(readonly options: IHeroMcpOptions = {}) {
    this.timeoutMs = options.timeoutMs ?? 30e3;
  }

  private queue = Promise.resolve();
  private generation = 0;
  private readonly observed = new WeakSet<Tab>();
  public enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const generation = this.generation;
    const next = this.queue.then(() => {
      if (generation !== this.generation) throw new ToolError('Session closed.');
      return fn();
    });
    this.queue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }
  private async observe(tab: Tab): Promise<void> {
    if (!tab?.on || this.observed.has(tab)) return;
    await tab.on('dialog', dialog => {
      void dialog.dismiss(false).catch(() => null);
    });
    this.observed.add(tab);
  }
  public async getHero(): Promise<Hero> {
    if (this.hero) return this.hero;
    this.heroPromise ??= (async () => {
      // An MCP process has no interactive terminal for the keep-alive prompt.
      const heroOptions = { ...(this.options.heroOptions ?? {}), sessionKeepAlive: false };
      let hero: Hero;
      let owned: ConnectionToHeroCore | undefined;
      const generation = this.generation;
      try {
        if (this.options.createHero) {
          hero = this.options.createHero(heroOptions);
        } else {
          if (!heroOptions.connectionToCore) {
            owned = connectToLocalCore(this.options.maxConcurrentClientCount);
            heroOptions.connectionToCore = owned;
          }
          hero = new Hero(heroOptions);
        }
      } catch (error) {
        await releaseLocalClient(owned);
        throw error;
      }
      let timer: NodeJS.Timeout | undefined;
      try {
        await Promise.race([
          hero.sessionId,
          new Promise<never>((_, reject) => {
            timer = setTimeout(
              () => reject(new ToolError('Timed out waiting for a browser session.')),
              this.timeoutMs,
            );
          }),
        ]);
        if (generation !== this.generation) throw new ToolError('Session closed.');
        if (heroOptions.mode !== 'browserless') await this.observe(hero.activeTab);
        if (generation !== this.generation) throw new ToolError('Session closed.');
      } catch (error) {
        void hero.close().catch(() => null);
        await releaseLocalClient(owned);
        throw error;
      } finally {
        clearTimeout(timer);
      }
      this.localClient = owned;
      this.hero = hero;
      return hero;
    })();
    const pending = this.heroPromise;
    try {
      return await pending;
    } catch (error) {
      if (this.heroPromise === pending) this.heroPromise = null;
      throw error;
    }
  }

  public async close(): Promise<void> {
    const hero = this.hero;
    this.hero = null;
    this.generation += 1;
    this.heroPromise = null;
    this.pagesLoaded = 0;
    this.reservations.clear();
    this.documents = new WeakMap();
    const owned = this.localClient;
    this.localClient = undefined;
    try {
      await hero?.close();
    } finally {
      await releaseLocalClient(owned);
    }
  }

  // NAVIGATION ///////////////////////////////////////////////////////////////////////////////////

  public async navigate(url: string): Promise<string> {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw new ToolError(`"${url}" is not an absolute URL.`);
    }
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      throw new ToolError('Only http and https URLs can be opened.');
    }
    this.assertDomainAllowed(parsed.href);
    this.assertPageBudget();
    const reservation = Symbol();
    this.reservations.add(reservation);
    let hero: Hero;
    try {
      hero = await this.getHero();
      await hero.goto(parsed.href, { timeoutMs: this.timeoutMs });
      if (!this.reservations.has(reservation)) throw new ToolError('Session closed.');
      this.pagesLoaded += 1;
    } finally {
      this.reservations.delete(reservation);
    }
    await this.waitForPage(hero.activeTab);
    this.documents.set(hero.activeTab, await this.documentTime(hero.activeTab));
    // describePage applies the domain rules to where the tab ended up (after redirects)
    return await this.describePage(hero.activeTab);
  }

  public async back(): Promise<string> {
    const hero = await this.getHero();
    const before = await this.documentTime(hero.activeTab);
    await hero.goBack({ timeoutMs: this.timeoutMs });
    await this.waitForPage(hero.activeTab);
    const after = await this.documentTime(hero.activeTab);
    this.documents.set(hero.activeTab, after);
    if (after !== before) {
      this.pagesLoaded += 1;
      if (this.options.maxPages !== undefined && this.pagesLoaded > this.options.maxPages) {
        this.pagesLoaded -= 1;
        await hero.goForward({ timeoutMs: this.timeoutMs }).catch(() => null);
        throw new ToolError('This session has used its page budget.');
      }
    }
    // describePage applies the domain rules to the page the history went back to
    return await this.describePage(hero.activeTab);
  }

  // READING //////////////////////////////////////////////////////////////////////////////////////

  public async snapshot(ref?: number): Promise<string> {
    const tab = await this.getTab();
    const timeOrigin = await this.documentTime(tab);
    if (this.refDocument?.tab !== tab || this.refDocument.timeOrigin !== timeOrigin) {
      this.refDocument = { tab, timeOrigin, offset: this.lastRef, nodeIds: new Set() };
    }
    const doc = this.refDocument;
    const result = await tab.getJsValue<ISnapshotResult>(
      `${snapshotScript}(${JSON.stringify({
        ref: ref === undefined ? undefined : this.resolveRef(tab, timeOrigin, ref),
        offset: doc.offset,
        timeOrigin,
        maxChars: this.options.maxSnapshotChars ?? 15e3,
      })})`,
      { world: 'isolated' },
    );
    if (result.error) throw new ToolError(result.error);
    // the URL of the document the outline came from
    await this.leaveIfNotAllowed(tab, result.url);
    for (const id of result.nodeIds) {
      doc.nodeIds.add(id);
      this.lastRef = Math.max(this.lastRef, doc.offset + id);
    }
    const header = `Page: ${result.title || '(no title)'} (${result.url})\n${result.refs} elements with a ref${
      result.truncated ? '; shortened to fit the size limit' : ''
    }.`;
    return `${header}\n\n${result.outline}`;
  }

  public async readMarkdown(fullPage = false): Promise<string> {
    const tab = await this.getTab();
    const page = await tab.getJsValue<IPageHtml>(`${pageHtmlScript}(${!fullPage})`, {
      world: 'isolated',
    });
    await this.leaveIfNotAllowed(tab, page.url);
    const markdown = pageToMarkdown(page, this.options.maxMarkdownChars ?? 40e3);
    return `Source: ${page.url}\n\n${markdown}`;
  }

  public async screenshot(): Promise<Buffer> {
    const tab = await this.getTab();
    const png = await tab.takeScreenshot({ format: 'png' });
    // the page may have navigated since getTab checked it
    await this.leaveIfNotAllowed(tab);
    return png;
  }

  public async evaluate(expression: string): Promise<string> {
    if (!this.options.allowJavaScript) throw new ToolError('Running JavaScript is turned off.');
    const tab = await this.getTab();
    const value = await tab.getJsValue(expression, { world: 'isolated' });
    return typeof value === 'string' ? value : (JSON.stringify(value, null, 2) ?? 'undefined');
  }

  // ACTIONS //////////////////////////////////////////////////////////////////////////////////////

  public async click(ref: number): Promise<string> {
    return await this.act(async (hero, element) => {
      await hero.click(element);
    }, ref);
  }

  public async type(ref: number, text: string, submit = false, clear = true): Promise<string> {
    return await this.act(async (hero, element) => {
      await hero.click(element);
      if (clear) {
        await hero.interact({ keyShortcut: 'selectAll' }, { keyPress: KeyboardKey.Backspace });
      }
      await hero.type(text);
      if (submit) await hero.interact({ keyPress: KeyboardKey.Enter });
    }, ref);
  }

  public async select(ref: number, value: string): Promise<string> {
    return await this.act(async (hero, element, tab, nodeId) => {
      await element.focus();
      const choice = await tab.getJsValue<{
        from: number;
        to: number;
        optionId: number;
        singleStep: boolean;
        error?: string;
      }>(
        `(() => {
          const el = NodeTracker.getWatchedNodeWithId(${nodeId}, false);
          if (!el || el.tagName !== 'SELECT') return { error: 'ref ${ref} is not a select element' };
          const wanted = ${JSON.stringify(value)};
          const options = [...el.options];
          const to = options.findIndex(x => x.value === wanted || x.text.trim() === wanted);
          if (to < 0) return { error: 'No option ' + JSON.stringify(wanted) + '. Options: ' + options.map(x => x.text.trim()).join(' | ') };
          if (el.matches(':disabled') || options[to].matches(':disabled')) return { error: 'The select or requested option is disabled.' };
          const from = el.selectedIndex;
          const between = options.slice(Math.min(from,to)+1,Math.max(from,to));
          const singleStep = from >= 0 && !el.multiple && el.size <= 1 && between.every(x=>x.matches(':disabled'));
          return { from, to, singleStep, optionId: NodeTracker.watchNode(options[to]) };
        })()`,
        { world: 'isolated' },
      );
      if (choice.error) throw new ToolError(choice.error);
      if (choice.to === choice.from) return;

      // A closed select emits a change on every arrow step. Use the keyboard
      // only when that single change can reach the requested option.
      const check = `(() => {
        const el = NodeTracker.getWatchedNodeWithId(${nodeId},false);
        const option = NodeTracker.getWatchedNodeWithId(${choice.optionId},false);
        const wanted = ${JSON.stringify(value)};
        if (!el?.isConnected || !option?.isConnected || option.closest('select') !== el ||
            el.matches(':disabled') || option.matches(':disabled') ||
            (option.value !== wanted && option.text.trim() !== wanted)) return false;
        if (!option.selected && apply) {
          el.selectedIndex = option.index;
          el.dispatchEvent(new Event('input',{bubbles:true,composed:true}));
          el.dispatchEvent(new Event('change',{bubbles:true}));
        }
        return option.selected;
      })()`;
      const selected = async (apply: boolean): Promise<boolean> =>
        await tab.getJsValue<boolean>(`((apply) => ${check})(${apply})`, { world: 'isolated' });
      if (choice.singleStep) {
        const key = choice.to > choice.from ? KeyboardKey.ArrowDown : KeyboardKey.ArrowUp;
        await hero.interact({ keyPress: key });
        if (await selected(false)) return;
        await hero.interact({ keyPress: KeyboardKey.Escape });
      }
      if (!(await selected(true)) || !(await selected(false))) {
        throw new ToolError(
          `The select (ref ${ref}) didn't take the option ${JSON.stringify(value)}.`,
        );
      }
      return 'To avoid intermediate changes, the option was set by script. The page saw untrusted input and change events.';
    }, ref);
  }

  public async scroll(direction: 'up' | 'down' = 'down', ref?: number): Promise<string> {
    if (ref) {
      // biome-ignore lint/suspicious/noShadow: the outer name is declared after this one
      return await this.act(async (hero, element) => {
        await hero.scrollTo(element);
      }, ref);
    }
    const tab = await this.getTab();
    const { x, y, height } = await tab.getJsValue<{ x: number; y: number; height: number }>(
      '({ x: window.scrollX, y: window.scrollY, height: window.innerHeight })',
      { world: 'isolated' },
    );
    const target = Math.max(0, y + (direction === 'down' ? 1 : -1) * Math.round(height * 0.8));
    const hero = await this.getHero();
    await hero.interact({ scroll: [x, target] });
    return await this.describePage(tab);
  }

  public async waitFor(
    condition: { text?: string; ref?: number; navigation?: boolean },
    timeoutMs = 10e3,
  ): Promise<string> {
    const tab = await this.getTab();
    if (condition.navigation) {
      await tab.waitForLocation('change', { timeoutMs });
      await this.waitForPage(tab);
      const time = await this.documentTime(tab);
      if (time !== this.documents.get(tab)) this.pagesLoaded += 1;
      this.documents.set(tab, time);
      await this.checkLocation(tab);
      return await this.describePage(tab);
    }
    const timeOrigin = condition.text ? 0 : await this.documentTime(tab);
    const nodeId = condition.text
      ? undefined
      : this.resolveRef(tab, timeOrigin, Number(condition.ref));
    const check = condition.text
      ? `(() => {
          const text = ${JSON.stringify(condition.text)};
          function matches(root) {
            if (root.innerText?.includes(text)) return true;
            for (const el of root.querySelectorAll('*')) {
              if (el.shadowRoot && matches(el.shadowRoot)) return true;
              if (root.host && el.checkVisibility?.({ visibilityProperty: true }) && el.innerText?.includes(text)) return true;
            }
            return !!root.host && [...root.childNodes].some(x => x.nodeType === 3 && x.textContent.includes(text));
          }
          return !!document.body && matches(document.body);
        })()`
      : `(() => { const el = NodeTracker.getWatchedNodeWithId(${nodeId}, false); return performance.timeOrigin === ${timeOrigin} && !!el && el.isConnected; })()`;
    const started = Date.now();
    for (;;) {
      if (await tab.getJsValue<boolean>(check, { world: 'isolated' })) {
        await this.leaveIfNotAllowed(tab);
        return `Found after ${Date.now() - started} ms.`;
      }
      const remaining = timeoutMs - (Date.now() - started);
      if (remaining <= 0) break;
      await tab.waitForMillis(Math.min(250, Math.ceil(timeoutMs / 4), remaining));
    }
    throw new ToolError(`Not found within ${timeoutMs} ms.`);
  }

  // TABS AND COOKIES /////////////////////////////////////////////////////////////////////////////

  public async listTabs(): Promise<string> {
    const hero = await this.getHero();
    const tabs = await hero.tabs;
    await Promise.all(tabs.map(candidate => this.observe(candidate)));
    const activeId = await hero.activeTab.tabId;
    const lines: string[] = [];
    for (let i = 0; i < tabs.length; i += 1) {
      const marker = (await tabs[i].tabId) === activeId ? ' (active)' : '';
      lines.push(`${i}: ${await tabs[i].url}${marker}`);
    }
    return lines.join('\n');
  }

  public async switchTab(index: number): Promise<string> {
    const hero = await this.getHero();
    const tabs = await hero.tabs;
    await Promise.all(tabs.map(candidate => this.observe(candidate)));
    const tab = tabs[index];
    if (!tab) throw new ToolError(`There is no tab ${index}. ${tabs.length} tabs are open.`);
    this.assertDomainAllowed(await tab.url);
    await hero.focusTab(tab);
    return await this.describePage(tab);
  }

  public async getCookies(): Promise<string> {
    const tab = await this.getTab();
    const cookies = await tab.cookieStorage.getItems();
    return JSON.stringify(
      cookies.map(x => ({ name: x.name, value: x.value, domain: x.domain, path: x.path })),
      null,
      2,
    );
  }

  // HELPERS //////////////////////////////////////////////////////////////////////////////////////

  /** Whether the agent may open a URL: http(s) only, on a host the domain rules allow. */
  public isDomainAllowed(url: string): boolean {
    let host: string;
    try {
      const parsed = new URL(url);
      if (!['http:', 'https:'].includes(parsed.protocol)) return false;
      host = normalizeHost(parsed.hostname);
    } catch {
      return false;
    }
    if (this.options.allowPrivateNetwork === false && isPrivateHost(host)) return false;
    const matches = (pattern: string): boolean => {
      const domain = normalizeHost(pattern.replace(/^\*?\./, ''));
      return host === domain || host.endsWith(`.${domain}`);
    };
    if (this.options.denyDomains?.some(matches)) return false;
    if (this.options.allowDomains?.length && !this.options.allowDomains.some(matches)) return false;
    return true;
  }

  /**
   * Where a tab may be: a URL the agent may open, about:blank (a new tab) or Chrome's own page for a load that
   * failed (its document's URL; the tab keeps the URL that failed).
   */
  private isLocationAllowed(url: string): boolean {
    return url === 'about:blank' || url.startsWith('chrome-error:') || this.isDomainAllowed(url);
  }

  private assertDomainAllowed(url: string): void {
    if (!this.isLocationAllowed(url)) {
      throw new ToolError(`${placeOf(url)} is not allowed by this server's domain rules.`);
    }
  }

  private assertPageBudget(): void {
    const max = this.options.maxPages;
    if (max !== undefined && this.pagesLoaded + this.reservations.size >= max) {
      throw new ToolError(`This session has used its budget of ${max} pages.`);
    }
  }

  private async getTab(): Promise<Tab> {
    const hero = await this.getHero();
    const tab = hero.activeTab;
    // a page can also navigate by itself (a timer, a meta refresh)
    await this.leaveIfNotAllowed(tab);
    return tab;
  }

  private resolveRef(tab: Tab, timeOrigin: number, ref: number): number {
    const doc = this.refDocument;
    if (doc?.tab !== tab || doc.timeOrigin !== timeOrigin || !doc.nodeIds.has(ref - doc.offset)) {
      throw new ToolError(`ref ${ref} is not on this page. Take a new snapshot.`);
    }
    return ref - doc.offset;
  }

  private async getElement(
    tab: Tab,
    ref: number,
    nodeId: number,
    timeOrigin: number,
  ): Promise<ISuperElement> {
    const exists = await tab.getJsValue<boolean>(
      `(() => { const el = NodeTracker.getWatchedNodeWithId(${nodeId}, false); return performance.timeOrigin === ${timeOrigin} && !!el && el.isConnected && el.ownerDocument === document; })()`,
      { world: 'isolated' },
    );
    if (!exists) {
      throw new ToolError(`ref ${ref} is not on this page. Take a new snapshot.`);
    }
    const coreFrame = tab.mainFrameEnvironment[InternalPropertiesSymbol].coreFramePromise;
    return createSuperElement(new AwaitedPath(null).withNodeId(null, nodeId), { coreFrame });
  }

  /** Runs an action on a ref, then follows a navigation or new tab it caused, applying the domain rules. */
  private async act(
    action: (
      hero: Hero,
      element: ISuperElement,
      tab: Tab,
      nodeId: number,
    ) => Promise<string | void>,
    ref: number,
  ): Promise<string> {
    const hero = await this.getHero();
    const tab = await this.getTab();
    const before = await this.documentTime(tab);
    const nodeId = this.resolveRef(tab, before, Number(ref));
    const element = await this.getElement(tab, ref, nodeId, before);
    const tabsBefore = (await hero.tabs).length;

    const actionNote = await action(hero, element, tab, nodeId);
    // give a click time to start a navigation
    await tab.waitForMillis(300);

    const notes: string[] = actionNote ? [actionNote] : [];
    const tabs = await hero.tabs;
    await Promise.all(tabs.map(candidate => this.observe(candidate)));
    const after = await this.documentTime(tab);
    this.documents.set(tab, after);
    if (after !== before) {
      this.pagesLoaded += 1;
      await this.waitForPage(tab);
      await this.checkLocation(tab);
    }
    for (let i = tabsBefore; i < tabs.length; i++) {
      const newTab = tabs[i];
      await this.waitForPage(newTab);
      const newUrl = await newTab.url;
      if (!this.isLocationAllowed(newUrl)) {
        await newTab.close();
        notes.push(`A new tab to ${newUrl} was closed: not allowed by the domain rules.`);
        continue;
      }
      if (newUrl !== 'about:blank') {
        if (
          this.options.maxPages !== undefined &&
          this.pagesLoaded + this.reservations.size >= this.options.maxPages
        ) {
          await newTab.close();
          notes.push('A new tab was closed because the page budget was exhausted.');
          continue;
        }
        this.pagesLoaded += 1;
        this.documents.set(newTab, await this.documentTime(newTab));
      }
      notes.push(`It opened a new tab (${i}): ${newUrl}. Use switch_tab to read it.`);
    }
    return [`Done. ${await this.describePage(tab)}`, ...notes].join('\n');
  }

  /** After a navigation the agent didn't ask for by URL: go back if it broke a rule. */
  private async checkLocation(tab: Tab): Promise<void> {
    const url = await tab.url;
    const max = this.options.maxPages;
    if (!this.isLocationAllowed(url)) {
      await tab.goBack({ timeoutMs: this.timeoutMs }).catch(() => null);
      // going back can fail, or land on a page the rules don't allow either
      await this.leaveIfNotAllowed(tab);
      throw new ToolError(
        `The page went to ${placeOf(url)}, which this server's domain rules don't allow, so it went back.`,
      );
    }
    if (max !== undefined && this.pagesLoaded > max) {
      this.pagesLoaded = max;
      await tab.goBack({ timeoutMs: this.timeoutMs }).catch(() => null);
      throw new ToolError(`This session has used its budget of ${max} pages, so it went back.`);
    }
  }

  /**
   * If the tab is on a page the domain rules don't allow, closes it for a new blank tab (so the page isn't in any
   * tab's history either) and throws.
   */
  private async leaveIfNotAllowed(tab: Tab, url?: string): Promise<void> {
    const location = url ?? (await tab.url);
    if (this.isLocationAllowed(location)) return;
    const hero = await this.getHero();
    const blank = await hero.newTab();
    await tab.close().catch(() => null);
    await hero.focusTab(blank);
    throw new ToolError(
      `The page went to ${placeOf(location)}, which this server's domain rules don't allow, so its tab was replaced by a blank one.`,
    );
  }

  private async documentTime(tab: Tab): Promise<number> {
    return await tab.getJsValue<number>('performance.timeOrigin', { world: 'isolated' });
  }

  private async waitForPage(tab: Tab): Promise<void> {
    await tab.waitForPaintingStable({ timeoutMs: this.timeoutMs }).catch(() => null);
  }

  /** Every tool that reports a page ends here, so this applies the domain rules to where the tab is now. */
  private async describePage(tab: Tab): Promise<string> {
    const [url, title] = await Promise.all([tab.url, tab.document.title]);
    await this.leaveIfNotAllowed(tab, url);
    return `Page: ${title || '(no title)'} (${url})`;
  }
}

/** The host of an http(s) URL, else its scheme, for messages. */
function placeOf(url: string): string {
  try {
    const { protocol, hostname } = new URL(url);
    return hostname && ['http:', 'https:'].includes(protocol) ? hostname : protocol;
  } catch {
    return 'an invalid URL';
  }
}

/** Lowercase and punycode, without the trailing dot of a fully qualified name. */
function normalizeHost(host: string): string {
  const name = host.toLowerCase().replace(/\.+$/, '');
  return domainToASCII(name) || name;
}

const privateAddresses = new BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
] as const) {
  privateAddresses.addSubnet(address, prefix, 'ipv4');
}
// IPv4-mapped IPv6 addresses (::ffff:127.0.0.1) match the IPv4 subnets
for (const [address, prefix] of [
  ['::', 96],
  ['fc00::', 7],
  ['fe80::', 10],
] as const) {
  privateAddresses.addSubnet(address, prefix, 'ipv6');
}
const privateNames = ['localhost', 'local', 'internal', 'home.arpa'];

/** Loopback, private, link-local and metadata addresses, and names that only resolve on a local network. */
function isPrivateHost(host: string): boolean {
  const address = host.replace(/^\[(.*)]$/, '$1');
  const family = isIP(address);
  if (family) return privateAddresses.check(address, family === 4 ? 'ipv4' : 'ipv6');
  return !host.includes('.') || privateNames.some(x => host === x || host.endsWith(`.${x}`));
}
