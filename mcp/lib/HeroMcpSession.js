"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ToolError = void 0;
const hero_1 = require("@stag-org/hero");
const TransportBridge_1 = require("@stag-org/net/lib/TransportBridge");
const internal_1 = require("@stag-org/hero/lib/internal");
const AwaitedPath_1 = require("@stag-org/awaited-dom/base/AwaitedPath");
const create_1 = require("@stag-org/awaited-dom/impl/create");
const snapshotScript_1 = require("./snapshotScript");
const markdown_1 = require("./markdown");
class ToolError extends Error {
}
exports.ToolError = ToolError;
let localCore;
/** A connection to a Hero Core in this process, started on first use (when no connectionToCore is set). */
function connectToLocalCore() {
    if (!localCore) {
        // eslint-disable-next-line global-require
        const Core = require('@stag-org/hero-core').default;
        localCore = new Core();
    }
    const bridge = new TransportBridge_1.default();
    localCore.addConnection(bridge.transportToClient);
    return new hero_1.ConnectionToHeroCore(bridge.transportToCore);
}
/** One Hero session driven by one MCP session. Created when the first tool needs a browser. */
class HeroMcpSession {
    constructor(options = {}) {
        this.options = options;
        this.pagesLoaded = 0;
        this.hero = null;
        this.heroPromise = null;
        this.timeoutMs = options.timeoutMs ?? 30e3;
    }
    async getHero() {
        if (this.hero)
            return this.hero;
        this.heroPromise ??= (async () => {
            const heroOptions = { ...(this.options.heroOptions ?? {}) };
            let hero;
            if (this.options.createHero) {
                hero = this.options.createHero(heroOptions);
            }
            else {
                heroOptions.connectionToCore ??= connectToLocalCore();
                hero = new hero_1.default(heroOptions);
            }
            await hero.sessionId;
            this.hero = hero;
            return hero;
        })();
        try {
            return await this.heroPromise;
        }
        catch (error) {
            this.heroPromise = null;
            throw error;
        }
    }
    async close() {
        const hero = this.hero;
        this.hero = null;
        this.heroPromise = null;
        this.pagesLoaded = 0;
        await hero?.close();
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
        const hero = await this.getHero();
        this.pagesLoaded += 1;
        await hero.goto(parsed.href, { timeoutMs: this.timeoutMs });
        await this.waitForPage(hero.activeTab);
        return await this.describePage(hero.activeTab);
    }
    async back() {
        const hero = await this.getHero();
        await hero.goBack({ timeoutMs: this.timeoutMs });
        await this.waitForPage(hero.activeTab);
        return await this.describePage(hero.activeTab);
    }
    // READING //////////////////////////////////////////////////////////////////////////////////////
    async snapshot(ref) {
        const tab = await this.getTab();
        const result = await tab.getJsValue(`${snapshotScript_1.snapshotScript}(${JSON.stringify({
            ref,
            maxChars: this.options.maxSnapshotChars ?? 15e3,
        })})`);
        if (result.error)
            throw new ToolError(result.error);
        const header = `Page: ${result.title || '(no title)'} (${result.url})\n${result.refs} elements with a ref${result.truncated ? '; shortened to fit the size limit' : ''}.`;
        return `${header}\n\n${result.outline}`;
    }
    async readMarkdown(fullPage = false) {
        const tab = await this.getTab();
        const page = await tab.getJsValue(`${markdown_1.pageHtmlScript}(${!fullPage})`);
        const markdown = (0, markdown_1.pageToMarkdown)(page, this.options.maxMarkdownChars ?? 40e3);
        return `Source: ${page.url}\n\n${markdown}`;
    }
    async screenshot() {
        const tab = await this.getTab();
        return await tab.takeScreenshot({ format: 'png' });
    }
    async evaluate(expression) {
        if (!this.options.allowJavaScript)
            throw new ToolError('Running JavaScript is turned off.');
        const tab = await this.getTab();
        const value = await tab.getJsValue(expression);
        return typeof value === 'string' ? value : JSON.stringify(value, null, 2);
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
        return await this.act(async (hero, element, tab) => {
            const choice = await tab.getJsValue(`(() => {
          const el = NodeTracker.getWatchedNodeWithId(${ref}, false);
          if (!el || el.tagName !== 'SELECT') return { error: 'ref ${ref} is not a select element' };
          const wanted = ${JSON.stringify(value)};
          const options = [...el.options];
          const to = options.findIndex(x => x.value === wanted || x.text.trim() === wanted);
          if (to < 0) return { error: 'No option ' + JSON.stringify(wanted) + '. Options: ' + options.map(x => x.text.trim()).join(' | ') };
          return { from: el.selectedIndex, to };
        })()`);
            if (choice.error)
                throw new ToolError(choice.error);
            if (choice.to === choice.from)
                return;
            // keyboard on the focused, closed select: the page sees trusted key events and a change event.
            // That works where Chrome's arrow keys change a closed select (Linux, Windows). On macOS they
            // open the menu instead and the value stays, so check the result rather than the OS (#151).
            await element.focus();
            const key = choice.to > choice.from ? hero_1.KeyboardKey.ArrowDown : hero_1.KeyboardKey.ArrowUp;
            for (let i = 0; i < Math.abs(choice.to - choice.from); i += 1) {
                await hero.interact({ keyPress: key });
            }
            if ((await this.selectedIndex(tab, ref)) === choice.to)
                return;
            // close a menu the keys may have opened, then set the value from script and fire the events a
            // user's choice fires. The page sees them as untrusted (isTrusted false), as with Playwright's
            // selectOption.
            await hero.interact({ keyPress: hero_1.KeyboardKey.Escape });
            await tab.getJsValue(`(() => {
          const el = NodeTracker.getWatchedNodeWithId(${ref}, false);
          el.selectedIndex = ${choice.to};
          el.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        })()`);
            if ((await this.selectedIndex(tab, ref)) !== choice.to) {
                throw new ToolError(`The select (ref ${ref}) didn't take the option ${JSON.stringify(value)}.`);
            }
            return ("The arrow keys didn't change this select (Chrome on macOS opens its menu instead), so " +
                'the option was set by script: the page saw untrusted input and change events.');
        }, ref);
    }
    async scroll(direction = 'down', ref) {
        if (ref) {
            return await this.act(async (hero, element) => {
                await hero.scrollTo(element);
            }, ref);
        }
        const tab = await this.getTab();
        const { y, height } = await tab.getJsValue('({ y: window.scrollY, height: window.innerHeight })');
        const target = Math.max(0, y + (direction === 'down' ? 1 : -1) * Math.round(height * 0.8));
        const hero = await this.getHero();
        await hero.interact({ scroll: [0, target] });
        return await this.describePage(tab);
    }
    async waitFor(condition, timeoutMs = 10e3) {
        const tab = await this.getTab();
        if (condition.navigation) {
            await tab.waitForLocation('change', { timeoutMs });
            this.pagesLoaded += 1;
            await this.waitForPage(tab);
            await this.checkLocation(tab);
            return await this.describePage(tab);
        }
        const check = condition.text
            ? `document.body ? document.body.innerText.includes(${JSON.stringify(condition.text)}) : false`
            : `(() => { const el = NodeTracker.getWatchedNodeWithId(${Number(condition.ref)}, false); return !!el && el.isConnected; })()`;
        const started = Date.now();
        while (Date.now() - started < timeoutMs) {
            if (await tab.getJsValue(check))
                return `Found after ${Date.now() - started} ms.`;
            await tab.waitForMillis(250);
        }
        throw new ToolError(`Not found within ${timeoutMs} ms.`);
    }
    // TABS AND COOKIES /////////////////////////////////////////////////////////////////////////////
    async listTabs() {
        const hero = await this.getHero();
        const tabs = await hero.tabs;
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
    isDomainAllowed(url) {
        let host;
        try {
            const parsed = new URL(url);
            if (!['http:', 'https:'].includes(parsed.protocol))
                return true;
            host = parsed.hostname.toLowerCase();
        }
        catch {
            return true;
        }
        const matches = (pattern) => {
            const domain = pattern.toLowerCase().replace(/^\*?\./, '');
            return host === domain || host.endsWith(`.${domain}`);
        };
        if (this.options.denyDomains?.some(matches))
            return false;
        if (this.options.allowDomains?.length && !this.options.allowDomains.some(matches))
            return false;
        return true;
    }
    assertDomainAllowed(url) {
        if (!this.isDomainAllowed(url)) {
            throw new ToolError(`${new URL(url).hostname} is not allowed by this server's domain rules.`);
        }
    }
    assertPageBudget() {
        const max = this.options.maxPages;
        if (max !== undefined && this.pagesLoaded >= max) {
            throw new ToolError(`This session has used its budget of ${max} pages.`);
        }
    }
    async getTab() {
        const hero = await this.getHero();
        return hero.activeTab;
    }
    async getElement(tab, ref) {
        const exists = await tab.getJsValue(`(() => { const el = NodeTracker.getWatchedNodeWithId(${Number(ref)}, false); return !!el && el.isConnected; })()`);
        if (!exists) {
            throw new ToolError(`ref ${ref} is not on this page. Take a new snapshot.`);
        }
        const coreFrame = tab.mainFrameEnvironment[internal_1.InternalPropertiesSymbol].coreFramePromise;
        return (0, create_1.createSuperElement)(new AwaitedPath_1.default(null).withNodeId(null, ref), { coreFrame });
    }
    async selectedIndex(tab, ref) {
        return await tab.getJsValue(`NodeTracker.getWatchedNodeWithId(${ref}, false)?.selectedIndex ?? -1`);
    }
    /** Runs an action on a ref, then follows a navigation or new tab it caused, applying the domain rules. */
    async act(action, ref) {
        const hero = await this.getHero();
        const tab = hero.activeTab;
        const element = await this.getElement(tab, Number(ref));
        const urlBefore = withoutHash(await tab.url);
        const tabsBefore = (await hero.tabs).length;
        const actionNote = await action(hero, element, tab);
        // give a click time to start a navigation
        await tab.waitForMillis(300);
        const notes = actionNote ? [actionNote] : [];
        const tabs = await hero.tabs;
        if (tabs.length > tabsBefore) {
            const newTab = tabs[tabs.length - 1];
            await newTab.waitForPaintingStable({ timeoutMs: this.timeoutMs }).catch(() => null);
            const newUrl = await newTab.url;
            if (!this.isDomainAllowed(newUrl)) {
                await newTab.close();
                notes.push(`A new tab to ${newUrl} was closed: not allowed by the domain rules.`);
            }
            else {
                notes.push(`It opened a new tab (${tabs.length - 1}): ${newUrl}. Use switch_tab to read it.`);
            }
        }
        if (withoutHash(await tab.url) !== urlBefore) {
            this.pagesLoaded += 1;
            await this.waitForPage(tab);
            await this.checkLocation(tab);
        }
        return [`Done. ${await this.describePage(tab)}`, ...notes].join('\n');
    }
    /** After a navigation the agent didn't ask for by URL: go back if it broke a rule. */
    async checkLocation(tab) {
        const url = await tab.url;
        const max = this.options.maxPages;
        if (!this.isDomainAllowed(url)) {
            await tab.goBack({ timeoutMs: this.timeoutMs }).catch(() => null);
            throw new ToolError(`The page went to ${new URL(url).hostname}, which this server's domain rules don't allow, so it went back.`);
        }
        if (max !== undefined && this.pagesLoaded > max) {
            this.pagesLoaded = max;
            await tab.goBack({ timeoutMs: this.timeoutMs }).catch(() => null);
            throw new ToolError(`This session has used its budget of ${max} pages, so it went back.`);
        }
    }
    async waitForPage(tab) {
        await tab.waitForPaintingStable({ timeoutMs: this.timeoutMs }).catch(() => null);
    }
    async describePage(tab) {
        const [url, title] = await Promise.all([tab.url, tab.document.title]);
        return `Page: ${title || '(no title)'} (${url})`;
    }
}
exports.default = HeroMcpSession;
function withoutHash(url) {
    return url.split('#')[0];
}
//# sourceMappingURL=HeroMcpSession.js.map