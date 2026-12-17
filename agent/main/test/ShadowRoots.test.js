"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const browserUtils_1 = require("@stag-org/unblocked-agent-testing/browserUtils");
const index_1 = require("@stag-org/unblocked-agent-testing/index");
const IInteractions_1 = require("@stag-org/unblocked-specification/agent/interact/IInteractions");
const index_2 = require("../index");
const server_1 = require("./server");
// #40: Hero reads shadow roots over DevTools and never changes attachShadow in the page
describe('Shadow roots', () => {
    let server;
    let page;
    let browser;
    let context;
    beforeAll(async () => {
        server = await server_1.TestServer.create(0);
        browser = new index_2.Browser(browserUtils_1.browserEngineOptions);
        await browser.launch();
        const logger = index_1.TestLogger.forTest(module);
        context = await browser.newContext({ logger });
    });
    afterEach(async () => {
        await page.close().catch(() => null);
        server.reset();
        await index_1.Helpers.afterEach();
    });
    beforeEach(async () => {
        index_1.TestLogger.testNumber += 1;
        page = await context.newPage();
    });
    afterAll(async () => {
        await server.stop();
        await context.close().catch(() => null);
        await browser.close();
        await index_1.Helpers.afterAll();
    });
    const elements = `
<script>
customElements.define('x-outer', class extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'closed' }).innerHTML = '<h2>outer</h2><x-inner></x-inner>';
  }
});
customElements.define('x-inner', class extends HTMLElement {
  constructor() {
    super();
    const root = this.attachShadow({ mode: 'closed' });
    root.innerHTML = '<button id="inner-button">click me</button><span id="clicks">0</span>';
    const button = root.querySelector('button');
    button.addEventListener('click', () => {
      const clicks = root.querySelector('#clicks');
      clicks.textContent = String(Number(clicks.textContent) + 1);
    });
  }
});
</script>`;
    it('leaves the page its own attachShadow and closed roots', async () => {
        server.setRoute('/closed.html', (req, res) => {
            res.end(`<body><x-outer id="outer"></x-outer>${elements}</body>`);
        });
        await page.goto(`${server.baseUrl}/closed.html`);
        await page.waitForLoad('DomContentLoaded');
        const pageView = await page.evaluate(`(() => {
      const host = document.querySelector('#outer');
      return {
        shadowRoot: host.shadowRoot,
        attachShadow: Function.prototype.toString.call(Element.prototype.attachShadow),
        shadowRootGetter: Function.prototype.toString.call(
          Object.getOwnPropertyDescriptor(Element.prototype, 'shadowRoot').get,
        ),
        modeGetter: Function.prototype.toString.call(
          Object.getOwnPropertyDescriptor(ShadowRoot.prototype, 'mode').get,
        ),
      };
    })()`);
        expect(pageView.shadowRoot).toBe(null);
        expect(pageView.attachShadow).toBe('function attachShadow() { [native code] }');
        expect(pageView.shadowRootGetter).toBe('function get shadowRoot() { [native code] }');
        expect(pageView.modeGetter).toBe('function get mode() { [native code] }');
    });
    it('queries and clicks inside nested closed roots', async () => {
        server.setRoute('/closed.html', (req, res) => {
            res.end(`<body><x-outer id="outer"></x-outer>${elements}</body>`);
        });
        await page.goto(`${server.baseUrl}/closed.html`);
        await page.waitForLoad('DomContentLoaded');
        const innerRoot = [
            'document',
            ['querySelector', '#outer'],
            'shadowRoot',
            ['querySelector', 'x-inner'],
            'shadowRoot',
        ];
        const heading = await page.mainFrame.jsPath.exec([
            'document',
            ['querySelector', '#outer'],
            'shadowRoot',
            ['querySelector', 'h2'],
            'textContent',
        ]);
        expect(heading.value).toBe('outer');
        await page.interact([
            {
                command: IInteractions_1.InteractionCommand.click,
                mousePosition: [...innerRoot, ['querySelector', '#inner-button']],
            },
        ]);
        const clicks = await page.mainFrame.jsPath.exec([
            ...innerRoot,
            ['querySelector', '#clicks'],
            'textContent',
        ]);
        expect(clicks.value).toBe('1');
    });
    it('finds closed roots attached after load, deep inside inserted content', async () => {
        server.setRoute('/later.html', (req, res) => {
            res.end(`<body><div id="existing"></div>${elements}</body>`);
        });
        await page.goto(`${server.baseUrl}/later.html`);
        await page.waitForLoad('DomContentLoaded');
        await page.evaluate(`(() => {
      // a root on an element that was already in the document
      document.querySelector('#existing').attachShadow({ mode: 'closed' }).innerHTML = '<p>existing</p>';
      // custom elements created deep inside a subtree inserted in one go
      const section = document.createElement('section');
      section.innerHTML = '<div><p><x-outer id="late"></x-outer></p></div>';
      document.body.appendChild(section);
    })()`);
        const existing = await page.mainFrame.jsPath.exec([
            'document',
            ['querySelector', '#existing'],
            'shadowRoot',
            ['querySelector', 'p'],
            'textContent',
        ]);
        expect(existing.value).toBe('existing');
        const inner = await page.mainFrame.jsPath.exec([
            'document',
            ['querySelector', '#late'],
            'shadowRoot',
            ['querySelector', 'x-inner'],
            'shadowRoot',
            ['querySelector', 'button'],
            'textContent',
        ]);
        expect(inner.value).toBe('click me');
    });
    it('finds closed roots in a child frame', async () => {
        server.setRoute('/child.html', (req, res) => {
            res.end(`<body><x-outer id="outer"></x-outer>${elements}</body>`);
        });
        server.setRoute('/parent.html', (req, res) => {
            res.end(`<body><iframe id="child" src="/child.html"></iframe></body>`);
        });
        await page.goto(`${server.baseUrl}/parent.html`);
        await page.waitForLoad('AllContentLoaded');
        const frame = page.frames.find(x => x.parentId);
        await frame.waitForLoad({ loadStatus: 'DomContentLoaded' });
        const heading = await frame.jsPath.exec([
            'document',
            ['querySelector', '#outer'],
            'shadowRoot',
            ['querySelector', 'h2'],
            'textContent',
        ]);
        expect(heading.value).toBe('outer');
        // and the parent frame's isolated world does not get the child's roots
        const parentView = await page.mainFrame.evaluate(`document.querySelectorAll('x-outer').length`, { isolateFromWebPageEnvironment: true });
        expect(parentView).toBe(0);
    });
    it('keeps finding roots after a navigation', async () => {
        server.setRoute('/closed.html', (req, res) => {
            res.end(`<body><x-outer id="outer"></x-outer>${elements}</body>`);
        });
        await page.goto(server.emptyPage);
        await page.goto(`${server.baseUrl}/closed.html`);
        await page.waitForLoad('DomContentLoaded');
        const heading = await page.mainFrame.jsPath.exec([
            'document',
            ['querySelector', '#outer'],
            'shadowRoot',
            ['querySelector', 'h2'],
            'textContent',
        ]);
        expect(heading.value).toBe('outer');
    });
});
//# sourceMappingURL=ShadowRoots.test.js.map