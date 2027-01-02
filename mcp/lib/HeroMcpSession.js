"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ToolError = void 0;
const net_1 = require("net");
const url_1 = require("url");
const hero_1 = __importStar(require("@stag-org/hero"));
const TransportBridge_1 = __importDefault(require("@stag-org/net/lib/TransportBridge"));
const internal_1 = require("@stag-org/hero/lib/internal");
const AwaitedPath_1 = __importDefault(require("@stag-org/awaited-dom/base/AwaitedPath"));
const create_1 = require("@stag-org/awaited-dom/impl/create");
const snapshotScript_1 = require("./snapshotScript");
const markdown_1 = require("./markdown");
class ToolError extends Error {
}
exports.ToolError = ToolError;
let localCore;
const clients = new Set();
async function releaseLocalClient(client) {
    if (!client || !clients.delete(client))
        return;
    const retired = clients.size ? undefined : localCore;
    if (retired)
        localCore = undefined;
    try {
        await client.disconnect();
    }
    finally {
        await retired?.close();
    }
}
/** A connection to a Hero Core in this process, started on first use (when no connectionToCore is set). */
function connectToLocalCore(maxConcurrentClientCount) {
    if (!localCore) {
        const Core = require('@stag-org/hero-core').default;
        localCore = new Core({ maxConcurrentClientCount });
    }
    const bridge = new TransportBridge_1.default();
    // trusted: the session's options are the operator's heroOptions. No tool passes session options or a sessionId.
    localCore.addConnection(bridge.transportToClient, { trusted: true });
    const client = new hero_1.ConnectionToHeroCore(bridge.transportToCore);
    clients.add(client);
    return client;
}
/** One Hero session driven by one MCP session. Created when the first tool needs a browser. */
class HeroMcpSession {
    constructor(options = {}) {
        this.options = options;
        this.pagesLoaded = 0;
        this.reservations = new Set();
        this.lastRef = 0;
        this.documents = new WeakMap();
        this.hero = null;
        this.heroPromise = null;
        this.queue = Promise.resolve();
        this.generation = 0;
        this.observed = new WeakSet();
        this.timeoutMs = options.timeoutMs ?? 30e3;
    }
    enqueue(fn) {
        const generation = this.generation;
        const next = this.queue.then(() => {
            if (generation !== this.generation)
                throw new ToolError('Session closed.');
            return fn();
        });
        this.queue = next.then(() => undefined, () => undefined);
        return next;
    }
    async observe(tab) {
        if (!tab?.on || this.observed.has(tab))
            return;
        await tab.on('dialog', dialog => {
            void dialog.dismiss(false).catch(() => null);
        });
        this.observed.add(tab);
    }
    async getHero() {
        if (this.hero)
            return this.hero;
        this.heroPromise ??= (async () => {
            // An MCP process has no interactive terminal for the keep-alive prompt.
            const heroOptions = { ...(this.options.heroOptions ?? {}), sessionKeepAlive: false };
            let hero;
            let owned;
            const generation = this.generation;
            try {
                if (this.options.createHero) {
                    hero = this.options.createHero(heroOptions);
                }
                else {
                    if (!heroOptions.connectionToCore) {
                        owned = connectToLocalCore(this.options.maxConcurrentClientCount);
                        heroOptions.connectionToCore = owned;
                    }
                    hero = new hero_1.default(heroOptions);
                }
            }
            catch (error) {
                await releaseLocalClient(owned);
                throw error;
            }
            let timer;
            try {
                await Promise.race([
                    hero.sessionId,
                    new Promise((_, reject) => {
                        timer = setTimeout(() => reject(new ToolError('Timed out waiting for a browser session.')), this.timeoutMs);
                    }),
                ]);
                if (generation !== this.generation)
                    throw new ToolError('Session closed.');
                if (heroOptions.mode !== 'browserless')
                    await this.observe(hero.activeTab);
                if (generation !== this.generation)
                    throw new ToolError('Session closed.');
            }
            catch (error) {
                void hero.close().catch(() => null);
                await releaseLocalClient(owned);
                throw error;
            }
            finally {
                clearTimeout(timer);
            }
            this.localClient = owned;
            this.hero = hero;
            return hero;
        })();
        const pending = this.heroPromise;
        try {
            return await pending;
        }
        catch (error) {
            if (this.heroPromise === pending)
                this.heroPromise = null;
            throw error;
        }
    }
    async close() {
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
        }
        finally {
            await releaseLocalClient(owned);
        }
    }
    // NAVIGATION ///////////////////////////////////////////////////////////////////////////////////
    async navigate(url) {
        let parsed;
        try {
            parsed = new URL(url);
        }
        catch {
            throw new ToolError(`"${url}" is not an absolute URL.`);
        }
        if (!['http:', 'https:'].includes(parsed.protocol)) {
            throw new ToolError('Only http and https URLs can be opened.');
        }
        this.assertDomainAllowed(parsed.href);
        this.assertPageBudget();
        const reservation = Symbol();
        this.reservations.add(reservation);
        let hero;
        try {
            hero = await this.getHero();
            await hero.goto(parsed.href, { timeoutMs: this.timeoutMs });
            if (!this.reservations.has(reservation))
                throw new ToolError('Session closed.');
            this.pagesLoaded += 1;
        }
        finally {
            this.reservations.delete(reservation);
        }
        await this.waitForPage(hero.activeTab);
        this.documents.set(hero.activeTab, await this.documentTime(hero.activeTab));
        // describePage applies the domain rules to where the tab ended up (after redirects)
        return await this.describePage(hero.activeTab);
    }
    async back() {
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
    async snapshot(ref) {
        const tab = await this.getTab();
        const timeOrigin = await this.documentTime(tab);
        if (this.refDocument?.tab !== tab || this.refDocument.timeOrigin !== timeOrigin) {
            this.refDocument = { tab, timeOrigin, offset: this.lastRef, nodeIds: new Set() };
        }
        const doc = this.refDocument;
        const result = await tab.getJsValue(`${snapshotScript_1.snapshotScript}(${JSON.stringify({
            ref: ref === undefined ? undefined : this.resolveRef(tab, timeOrigin, ref),
            offset: doc.offset,
            timeOrigin,
            maxChars: this.options.maxSnapshotChars ?? 15e3,
        })})`, { world: 'isolated' });
        if (result.error)
            throw new ToolError(result.error);
        // the URL of the document the outline came from
        await this.leaveIfNotAllowed(tab, result.url);
        for (const id of result.nodeIds) {
            doc.nodeIds.add(id);
            this.lastRef = Math.max(this.lastRef, doc.offset + id);
        }
        const header = `Page: ${result.title || '(no title)'} (${result.url})\n${result.refs} elements with a ref${result.truncated ? '; shortened to fit the size limit' : ''}.`;
        return `${header}\n\n${result.outline}`;
    }
    async readMarkdown(fullPage = false) {
        const tab = await this.getTab();
        const page = await tab.getJsValue(`${markdown_1.pageHtmlScript}(${!fullPage})`, {
            world: 'isolated',
        });
        await this.leaveIfNotAllowed(tab, page.url);
        const markdown = (0, markdown_1.pageToMarkdown)(page, this.options.maxMarkdownChars ?? 40e3);
        return `Source: ${page.url}\n\n${markdown}`;
    }
    async screenshot() {
        const tab = await this.getTab();
        const png = await tab.takeScreenshot({ format: 'png' });
        // the page may have navigated since getTab checked it
        await this.leaveIfNotAllowed(tab);
        return png;
    }
    async evaluate(expression) {
        if (!this.options.allowJavaScript)
            throw new ToolError('Running JavaScript is turned off.');
        const tab = await this.getTab();
        const value = await tab.getJsValue(expression, { world: 'isolated' });
        return typeof value === 'string' ? value : (JSON.stringify(value, null, 2) ?? 'undefined');
    }
    // ACTIONS //////////////////////////////////////////////////////////////////////////////////////
    async click(ref) {
        return await this.act(async (hero, element) => {
            await hero.click(element);
        }, ref);
    }
    async type(ref, text, submit = false, clear = true) {
        return await this.act(async (hero, element) => {
            await hero.click(element);
            if (clear) {
                await hero.interact({ keyShortcut: 'selectAll' }, { keyPress: hero_1.KeyboardKey.Backspace });
            }
            await hero.type(text);
            if (submit)
                await hero.interact({ keyPress: hero_1.KeyboardKey.Enter });
        }, ref);
    }
    async select(ref, value) {
        return await this.act(async (hero, element, tab, nodeId) => {
            await element.focus();
            const choice = await tab.getJsValue(`(() => {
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
        })()`, { world: 'isolated' });
            if (choice.error)
                throw new ToolError(choice.error);
            if (choice.to === choice.from)
                return;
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
            const selected = async (apply) => await tab.getJsValue(`((apply) => ${check})(${apply})`, { world: 'isolated' });
            if (choice.singleStep) {
                const key = choice.to > choice.from ? hero_1.KeyboardKey.ArrowDown : hero_1.KeyboardKey.ArrowUp;
                await hero.interact({ keyPress: key });
                if (await selected(false))
                    return;
                await hero.interact({ keyPress: hero_1.KeyboardKey.Escape });
            }
            if (!(await selected(true)) || !(await selected(false))) {
                throw new ToolError(`The select (ref ${ref}) didn't take the option ${JSON.stringify(value)}.`);
            }
            return 'To avoid intermediate changes, the option was set by script. The page saw untrusted input and change events.';
        }, ref);
    }
    async scroll(direction = 'down', ref) {
        if (ref) {
            // biome-ignore lint/suspicious/noShadow: the outer name is declared after this one
            return await this.act(async (hero, element) => {
                await hero.scrollTo(element);
            }, ref);
        }
        const tab = await this.getTab();
        const { x, y, height } = await tab.getJsValue('({ x: window.scrollX, y: window.scrollY, height: window.innerHeight })', { world: 'isolated' });
        const target = Math.max(0, y + (direction === 'down' ? 1 : -1) * Math.round(height * 0.8));
        const hero = await this.getHero();
        await hero.interact({ scroll: [x, target] });
        return await this.describePage(tab);
    }
    async waitFor(condition, timeoutMs = 10e3) {
        const tab = await this.getTab();
        if (condition.navigation) {
            await tab.waitForLocation('change', { timeoutMs });
            await this.waitForPage(tab);
            const time = await this.documentTime(tab);
            if (time !== this.documents.get(tab))
                this.pagesLoaded += 1;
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
            if (await tab.getJsValue(check, { world: 'isolated' })) {
                await this.leaveIfNotAllowed(tab);
                return `Found after ${Date.now() - started} ms.`;
            }
            const remaining = timeoutMs - (Date.now() - started);
            if (remaining <= 0)
                break;
            await tab.waitForMillis(Math.min(250, Math.ceil(timeoutMs / 4), remaining));
        }
        throw new ToolError(`Not found within ${timeoutMs} ms.`);
    }
    // TABS AND COOKIES /////////////////////////////////////////////////////////////////////////////
    async listTabs() {
        const hero = await this.getHero();
        const tabs = await hero.tabs;
        await Promise.all(tabs.map(candidate => this.observe(candidate)));
        const activeId = await hero.activeTab.tabId;
        const lines = [];
        for (let i = 0; i < tabs.length; i += 1) {
            const marker = (await tabs[i].tabId) === activeId ? ' (active)' : '';
            lines.push(`${i}: ${await tabs[i].url}${marker}`);
        }
        return lines.join('\n');
    }
    async switchTab(index) {
        const hero = await this.getHero();
        const tabs = await hero.tabs;
        await Promise.all(tabs.map(candidate => this.observe(candidate)));
        const tab = tabs[index];
        if (!tab)
            throw new ToolError(`There is no tab ${index}. ${tabs.length} tabs are open.`);
        this.assertDomainAllowed(await tab.url);
        await hero.focusTab(tab);
        return await this.describePage(tab);
    }
    async getCookies() {
        const tab = await this.getTab();
        const cookies = await tab.cookieStorage.getItems();
        return JSON.stringify(cookies.map(x => ({ name: x.name, value: x.value, domain: x.domain, path: x.path })), null, 2);
    }
    // HELPERS //////////////////////////////////////////////////////////////////////////////////////
    /** Whether the agent may open a URL: http(s) only, on a host the domain rules allow. */
    isDomainAllowed(url) {
        let host;
        try {
            const parsed = new URL(url);
            if (!['http:', 'https:'].includes(parsed.protocol))
                return false;
            host = normalizeHost(parsed.hostname);
        }
        catch {
            return false;
        }
        if (this.options.allowPrivateNetwork === false && isPrivateHost(host))
            return false;
        const matches = (pattern) => {
            const domain = normalizeHost(pattern.replace(/^\*?\./, ''));
            return host === domain || host.endsWith(`.${domain}`);
        };
        if (this.options.denyDomains?.some(matches))
            return false;
        if (this.options.allowDomains?.length && !this.options.allowDomains.some(matches))
            return false;
        return true;
    }
    /**
     * Where a tab may be: a URL the agent may open, about:blank (a new tab) or Chrome's own page for a load that
     * failed (its document's URL; the tab keeps the URL that failed).
     */
    isLocationAllowed(url) {
        return url === 'about:blank' || url.startsWith('chrome-error:') || this.isDomainAllowed(url);
    }
    assertDomainAllowed(url) {
        if (!this.isLocationAllowed(url)) {
            throw new ToolError(`${placeOf(url)} is not allowed by this server's domain rules.`);
        }
    }
    assertPageBudget() {
        const max = this.options.maxPages;
        if (max !== undefined && this.pagesLoaded + this.reservations.size >= max) {
            throw new ToolError(`This session has used its budget of ${max} pages.`);
        }
    }
    async getTab() {
        const hero = await this.getHero();
        const tab = hero.activeTab;
        // a page can also navigate by itself (a timer, a meta refresh)
        await this.leaveIfNotAllowed(tab);
        return tab;
    }
    resolveRef(tab, timeOrigin, ref) {
        const doc = this.refDocument;
        if (doc?.tab !== tab || doc.timeOrigin !== timeOrigin || !doc.nodeIds.has(ref - doc.offset)) {
            throw new ToolError(`ref ${ref} is not on this page. Take a new snapshot.`);
        }
        return ref - doc.offset;
    }
    async getElement(tab, ref, nodeId, timeOrigin) {
        const exists = await tab.getJsValue(`(() => { const el = NodeTracker.getWatchedNodeWithId(${nodeId}, false); return performance.timeOrigin === ${timeOrigin} && !!el && el.isConnected && el.ownerDocument === document; })()`, { world: 'isolated' });
        if (!exists) {
            throw new ToolError(`ref ${ref} is not on this page. Take a new snapshot.`);
        }
        const coreFrame = tab.mainFrameEnvironment[internal_1.InternalPropertiesSymbol].coreFramePromise;
        return (0, create_1.createSuperElement)(new AwaitedPath_1.default(null).withNodeId(null, nodeId), { coreFrame });
    }
    /** Runs an action on a ref, then follows a navigation or new tab it caused, applying the domain rules. */
    async act(action, ref) {
        const hero = await this.getHero();
        const tab = await this.getTab();
        const before = await this.documentTime(tab);
        const nodeId = this.resolveRef(tab, before, Number(ref));
        const element = await this.getElement(tab, ref, nodeId, before);
        const tabsBefore = (await hero.tabs).length;
        const actionNote = await action(hero, element, tab, nodeId);
        // give a click time to start a navigation
        await tab.waitForMillis(300);
        const notes = actionNote ? [actionNote] : [];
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
                if (this.options.maxPages !== undefined &&
                    this.pagesLoaded + this.reservations.size >= this.options.maxPages) {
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
    async checkLocation(tab) {
        const url = await tab.url;
        const max = this.options.maxPages;
        if (!this.isLocationAllowed(url)) {
            await tab.goBack({ timeoutMs: this.timeoutMs }).catch(() => null);
            // going back can fail, or land on a page the rules don't allow either
            await this.leaveIfNotAllowed(tab);
            throw new ToolError(`The page went to ${placeOf(url)}, which this server's domain rules don't allow, so it went back.`);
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
    async leaveIfNotAllowed(tab, url) {
        const location = url ?? (await tab.url);
        if (this.isLocationAllowed(location))
            return;
        const hero = await this.getHero();
        const blank = await hero.newTab();
        await tab.close().catch(() => null);
        await hero.focusTab(blank);
        throw new ToolError(`The page went to ${placeOf(location)}, which this server's domain rules don't allow, so its tab was replaced by a blank one.`);
    }
    async documentTime(tab) {
        return await tab.getJsValue('performance.timeOrigin', { world: 'isolated' });
    }
    async waitForPage(tab) {
        await tab.waitForPaintingStable({ timeoutMs: this.timeoutMs }).catch(() => null);
    }
    /** Every tool that reports a page ends here, so this applies the domain rules to where the tab is now. */
    async describePage(tab) {
        const [url, title] = await Promise.all([tab.url, tab.document.title]);
        await this.leaveIfNotAllowed(tab, url);
        return `Page: ${title || '(no title)'} (${url})`;
    }
}
exports.default = HeroMcpSession;
/** The host of an http(s) URL, else its scheme, for messages. */
function placeOf(url) {
    try {
        const { protocol, hostname } = new URL(url);
        return hostname && ['http:', 'https:'].includes(protocol) ? hostname : protocol;
    }
    catch {
        return 'an invalid URL';
    }
}
/** Lowercase and punycode, without the trailing dot of a fully qualified name. */
function normalizeHost(host) {
    const name = host.toLowerCase().replace(/\.+$/, '');
    return (0, url_1.domainToASCII)(name) || name;
}
const privateAddresses = new net_1.BlockList();
for (const [address, prefix] of [
    ['0.0.0.0', 8],
    ['10.0.0.0', 8],
    ['100.64.0.0', 10],
    ['127.0.0.0', 8],
    ['169.254.0.0', 16],
    ['172.16.0.0', 12],
    ['192.0.0.0', 24],
    ['192.168.0.0', 16],
]) {
    privateAddresses.addSubnet(address, prefix, 'ipv4');
}
// IPv4-mapped IPv6 addresses (::ffff:127.0.0.1) match the IPv4 subnets
for (const [address, prefix] of [
    ['::', 96],
    ['fc00::', 7],
    ['fe80::', 10],
]) {
    privateAddresses.addSubnet(address, prefix, 'ipv6');
}
const privateNames = ['localhost', 'local', 'internal', 'home.arpa'];
/** Loopback, private, link-local and metadata addresses, and names that only resolve on a local network. */
function isPrivateHost(host) {
    const address = host.replace(/^\[(.*)]$/, '$1');
    const family = (0, net_1.isIP)(address);
    if (family)
        return privateAddresses.check(address, family === 4 ? 'ipv4' : 'ipv6');
    return !host.includes('.') || privateNames.some(x => host === x || host.endsWith(`.${x}`));
}
//# sourceMappingURL=HeroMcpSession.js.map