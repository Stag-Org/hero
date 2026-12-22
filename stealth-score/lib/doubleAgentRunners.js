"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ControlRunnerFactory = exports.HeroRunnerFactory = void 0;
const ControlBrowser_1 = require("./ControlBrowser");
/**
 * Runners for DoubleAgent's assignments: each assignment is a list of pages (per plugin) to load, wait on and
 * sometimes click through. DoubleAgent's own runner logs errors and carries on, so these record them in
 * `errors` and the test fails on any.
 */
const pageTimeoutMs = 60e3;
class PageRunner {
    constructor(label, errors, skipPluginIds) {
        this.label = label;
        this.errors = errors;
        this.skipPluginIds = skipPluginIds;
        this.hasNavigated = false;
    }
    async run(assignment) {
        for (const [pluginId, pages] of Object.entries(assignment.pagesByPlugin)) {
            if (this.skipPluginIds.includes(pluginId))
                continue;
            for (const page of pages) {
                if (page.isRedirect)
                    continue;
                try {
                    await this.runPage(page);
                }
                catch (error) {
                    this.errors.push(`${this.label} ${assignment.userAgentId} ${pluginId} ${new URL(page.url).pathname}: ${String(error.message ?? error).split('\n')[0]}`);
                    return;
                }
            }
        }
    }
    /**
     * For a page whose script opens the next page (#300): waits until the browser has left it, so the next step finds
     * the next page already open instead of opening it itself.
     */
    async waitForUrlChange(page, currentUrl) {
        const end = Date.now() + pageTimeoutMs;
        while ((await currentUrl()) === page.url) {
            if (Date.now() > end)
                throw new Error('the page did not open the next page itself');
            await new Promise(resolve => setTimeout(resolve, 100));
        }
    }
}
class HeroRunner extends PageRunner {
    constructor(hero, errors, skipPluginIds) {
        super('hero', errors, skipPluginIds);
        this.hero = hero;
    }
    async stop() {
        await this.hero.close();
    }
    async runPage(page) {
        const { hero } = this;
        if (!this.hasNavigated || page.url !== (await hero.url)) {
            const resource = await hero.goto(page.url, { timeoutMs: pageTimeoutMs });
            const statusCode = await resource.response.statusCode;
            if (statusCode >= 400)
                throw new Error(`status ${statusCode}`);
        }
        this.hasNavigated = true;
        await hero.waitForPaintingStable({ timeoutMs: pageTimeoutMs });
        if (page.waitForElementSelector) {
            await hero.waitForElement(hero.document.querySelector(page.waitForElementSelector), {
                waitForVisible: true,
                timeoutMs: pageTimeoutMs,
            });
        }
        if (page.clickElementSelector) {
            const element = hero.document.querySelector(page.clickElementSelector);
            await hero.waitForElement(element, { waitForVisible: true, timeoutMs: pageTimeoutMs });
            await hero.click(element);
            await hero.waitForLocation('change', { timeoutMs: pageTimeoutMs });
            await hero.waitForLoad('DomContentLoaded', { timeoutMs: pageTimeoutMs });
        }
        if (page.navigatesItself) {
            await this.waitForUrlChange(page, async () => await hero.url);
            await hero.waitForLoad('DomContentLoaded', { timeoutMs: pageTimeoutMs });
        }
    }
}
class HeroRunnerFactory {
    constructor(createHero, skipPluginIds) {
        this.createHero = createHero;
        this.skipPluginIds = skipPluginIds;
        this.errors = [];
    }
    runnerId() {
        return 'hero';
    }
    async startFactory() {
        // Hero sessions start on demand
    }
    async spawnRunner(assignment) {
        const { operatingSystemName, operatingSystemVersion, browserName, browserVersion } = assignment.browserMeta;
        const hero = this.createHero(`~ ${operatingSystemName} = ${operatingSystemVersion} & ${browserName} = ${browserVersion}`);
        return new HeroRunner(hero, this.errors, this.skipPluginIds);
    }
    async stopFactory() {
        // each runner closes its own session
    }
}
exports.HeroRunnerFactory = HeroRunnerFactory;
class ControlRunner extends PageRunner {
    constructor(browser, cdp, errors, skipPluginIds) {
        super('control', errors, skipPluginIds);
        this.browser = browser;
        this.cdp = cdp;
    }
    async attach() {
        const { cdp } = this;
        let page;
        for (let i = 0; i < 50 && !page; i += 1) {
            const { targetInfos } = await cdp.send('Target.getTargets');
            page = targetInfos.find(x => x.type === 'page');
            if (!page)
                await new Promise(resolve => setTimeout(resolve, 100));
        }
        if (!page)
            throw new Error('the control browser opened no page');
        ({ sessionId: this.sessionId } = await cdp.send('Target.attachToTarget', {
            targetId: page.targetId,
            flatten: true,
        }));
        await cdp.send('Page.enable', {}, this.sessionId);
        const { frameTree } = await cdp.send('Page.getFrameTree', {}, this.sessionId);
        this.frameId = frameTree.frame.id;
    }
    async stop() {
        await this.browser.close();
    }
    async runPage(page) {
        const { cdp, sessionId } = this;
        if (!this.hasNavigated || page.url !== (await this.currentUrl())) {
            const loaded = cdp.waitForEvent('Page.loadEventFired', sessionId, pageTimeoutMs);
            const { errorText } = await cdp.send('Page.navigate', { url: page.url }, sessionId);
            if (errorText)
                throw new Error(errorText);
            await loaded;
        }
        this.hasNavigated = true;
        if (page.waitForElementSelector)
            await this.waitForVisible(page.waitForElementSelector);
        if (page.clickElementSelector) {
            const box = await this.waitForVisible(page.clickElementSelector);
            const navigated = cdp.waitForEvent('Page.frameNavigated', sessionId, pageTimeoutMs, (x) => !x.frame.parentId);
            const loaded = cdp.waitForEvent('Page.loadEventFired', sessionId, pageTimeoutMs);
            for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
                await cdp.send('Input.dispatchMouseEvent', { type, x: box.x, y: box.y, button: 'left', clickCount: 1 }, sessionId);
            }
            await navigated;
            await loaded;
        }
        if (page.navigatesItself)
            await this.waitForUrlChange(page, () => this.currentUrl());
    }
    async currentUrl() {
        const { frameTree } = await this.cdp.send('Page.getFrameTree', {}, this.sessionId);
        return frameTree.frame.url;
    }
    /**
     * Polls with the DOM domain (no script runs in the page) until the element has a box, and returns its center.
     */
    async waitForVisible(selector) {
        const { cdp, sessionId } = this;
        const end = Date.now() + pageTimeoutMs;
        while (Date.now() < end) {
            const { root } = await cdp.send('DOM.getDocument', { depth: 0 }, sessionId);
            const { nodeId } = await cdp
                .send('DOM.querySelector', { nodeId: root.nodeId, selector }, sessionId)
                .catch(() => ({ nodeId: 0 }));
            if (nodeId) {
                const box = await cdp.send('DOM.getBoxModel', { nodeId }, sessionId).catch(() => null);
                if (box?.model?.width && box.model.height) {
                    const [x1, y1, , , x3, y3] = box.model.content;
                    return { x: (x1 + x3) / 2, y: (y1 + y3) / 2 };
                }
            }
            await new Promise(resolve => setTimeout(resolve, 100));
        }
        throw new Error(`${selector} never became visible`);
    }
}
/**
 * The control: the same Chrome binary started plainly (see ControlBrowser), one browser per assignment.
 */
class ControlRunnerFactory {
    constructor(executablePath, extraArgs, skipPluginIds) {
        this.executablePath = executablePath;
        this.extraArgs = extraArgs;
        this.skipPluginIds = skipPluginIds;
        this.errors = [];
    }
    runnerId() {
        return 'control';
    }
    async startFactory() {
        // a browser starts per assignment
    }
    async spawnRunner() {
        const browser = new ControlBrowser_1.default(this.executablePath);
        try {
            const cdp = await browser.openForDriving(this.extraArgs);
            const runner = new ControlRunner(browser, cdp, this.errors, this.skipPluginIds);
            await runner.attach();
            return runner;
        }
        catch (error) {
            await browser.close();
            this.errors.push(`control: could not start: ${error.message}`);
            throw error;
        }
    }
    async stopFactory() {
        // each runner closes its own browser
    }
}
exports.ControlRunnerFactory = ControlRunnerFactory;
//# sourceMappingURL=doubleAgentRunners.js.map