import { browserEngineOptions } from '@stag-org/unblocked-agent-testing/browserUtils';
import { Helpers, TestLogger } from '@stag-org/unblocked-agent-testing/index';
import IJsPath from '@stag-org/js-path/interfaces/IJsPath';
import { InteractionCommand } from '@stag-org/unblocked-specification/agent/interact/IInteractions';
import { Browser, BrowserContext, Page } from '../index';
import { TestServer } from './server';

// #40: Hero reads shadow roots over DevTools and never changes attachShadow in the page
describe('Shadow roots', () => {
  let server: TestServer;
  let page: Page;
  let browser: Browser;
  let context: BrowserContext;

  beforeAll(async () => {
    server = await TestServer.create(0);
    browser = new Browser(browserEngineOptions);
    await browser.launch();
    const logger = TestLogger.forTest(module);
    context = await browser.newContext({ logger });
  });

  afterEach(async () => {
    await page.close().catch(() => null);
    server.reset();
    await Helpers.afterEach();
  });

  beforeEach(async () => {
    TestLogger.testNumber += 1;
    page = await context.newPage();
  });

  afterAll(async () => {
    await server.stop();
    await context.close().catch(() => null);
    await browser.close();
    await Helpers.afterAll();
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
    const pageView = await page.evaluate<any>(`(() => {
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

    const innerRoot: IJsPath = [
      'document',
      ['querySelector', '#outer'],
      'shadowRoot',
      ['querySelector', 'x-inner'],
      'shadowRoot',
    ];
    const heading = await page.mainFrame.jsPath.exec<string>([
      'document',
      ['querySelector', '#outer'],
      'shadowRoot',
      ['querySelector', 'h2'],
      'textContent',
    ]);
    expect(heading.value).toBe('outer');

    await page.interact([
      {
        command: InteractionCommand.click,
        mousePosition: [...innerRoot, ['querySelector', '#inner-button']],
      },
    ]);
    const clicks = await page.mainFrame.jsPath.exec<string>([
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

    const existing = await page.mainFrame.jsPath.exec<string>([
      'document',
      ['querySelector', '#existing'],
      'shadowRoot',
      ['querySelector', 'p'],
      'textContent',
    ]);
    expect(existing.value).toBe('existing');
    const inner = await page.mainFrame.jsPath.exec<string>([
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
    await frame!.waitForLoad({ loadStatus: 'DomContentLoaded' });
    const heading = await frame!.jsPath.exec<string>([
      'document',
      ['querySelector', '#outer'],
      'shadowRoot',
      ['querySelector', 'h2'],
      'textContent',
    ]);
    expect(heading.value).toBe('outer');
    // and the parent frame's isolated world does not get the child's roots
    const parentView = await page.mainFrame.evaluate<number>(
      `document.querySelectorAll('x-outer').length`,
      { isolateFromWebPageEnvironment: true },
    );
    expect(parentView).toBe(0);
  });

  it('keeps finding roots after a navigation', async () => {
    server.setRoute('/closed.html', (req, res) => {
      res.end(`<body><x-outer id="outer"></x-outer>${elements}</body>`);
    });
    await page.goto(server.emptyPage);
    await page.goto(`${server.baseUrl}/closed.html`);
    await page.waitForLoad('DomContentLoaded');
    const heading = await page.mainFrame.jsPath.exec<string>([
      'document',
      ['querySelector', '#outer'],
      'shadowRoot',
      ['querySelector', 'h2'],
      'textContent',
    ]);
    expect(heading.value).toBe('outer');
  });

  const headingPath: IJsPath = [
    'document',
    ['querySelector', '#outer'],
    'shadowRoot',
    ['querySelector', 'h2'],
    'textContent',
  ];

  it('answers two queries of the same closed root made together', async () => {
    server.setRoute('/closed.html', (req, res) => {
      res.end(`<body><x-outer id="outer"></x-outer>${elements}</body>`);
    });
    await page.goto(`${server.baseUrl}/closed.html`);
    await page.waitForLoad('DomContentLoaded');
    const headings = await Promise.all([
      page.mainFrame.jsPath.exec<string>(headingPath),
      page.mainFrame.jsPath.exec<string>(headingPath),
      page.mainFrame.jsPath.exec<string>(headingPath),
    ]);
    expect(headings.map(x => x.value)).toEqual(['outer', 'outer', 'outer']);
  });

  it("keeps a check's handles while another frame's check finishes", async () => {
    server.setRoute('/child.html', (req, res) => {
      res.end(`<body><x-outer id="outer"></x-outer>${elements}</body>`);
    });
    server.setRoute('/parent.html', (req, res) => {
      res.end(`<body><x-outer id="outer"></x-outer><iframe src="/child.html"></iframe>${elements}`);
    });
    await page.goto(`${server.baseUrl}/parent.html`);
    await page.waitForLoad('AllContentLoaded');
    const child = page.frames.find(x => x.parentId)!;
    await child.waitForLoad({ loadStatus: 'DomContentLoaded' });
    const { shadowRoots } = page.framesManager;
    const note = `ShadowRoots.noteHost(document.querySelector('#outer'))`;
    for (const frame of [page.mainFrame, child]) {
      await frame.evaluate(note, { isolateFromWebPageEnvironment: true });
    }

    // the whole check of the parent frame runs while the child's check waits to describe its host
    const session = child.devtoolsSession;
    const send = session.send.bind(session) as (...args: unknown[]) => Promise<any>;
    let parentCheck: Promise<number> | undefined;
    vi.spyOn(session, 'send').mockImplementation((async (...args: unknown[]) => {
      if (args[0] === 'DOM.describeNode' && !parentCheck) {
        parentCheck = shadowRoots.checkHosts(page.mainFrame);
        await parentCheck;
      }
      return send(...args);
    }) as any);
    try {
      expect(await shadowRoots.checkHosts(child)).toBe(1);
      expect(await parentCheck).toBe(1);
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('checks a host again once it is back in the document', async () => {
    server.setRoute('/closed.html', (req, res) => {
      res.end(`<body><x-outer id="outer"></x-outer>${elements}</body>`);
    });
    await page.goto(`${server.baseUrl}/closed.html`);
    await page.waitForLoad('DomContentLoaded');
    const { shadowRoots } = page.framesManager;
    const isolated = { isolateFromWebPageEnvironment: true };
    await page.mainFrame.evaluate(
      `window.host = document.querySelector('#outer');
       ShadowRoots.noteHost(host);
       host.remove();`,
      isolated,
    );
    expect(await shadowRoots.checkHosts(page.mainFrame)).toBe(0);
    // the recorder notes a host each time it is inserted
    await page.mainFrame.evaluate(
      `document.body.append(host); ShadowRoots.noteHost(host);`,
      isolated,
    );
    expect(await shadowRoots.checkHosts(page.mainFrame)).toBe(1);
  });

  it('checks a host again once its element is defined', async () => {
    server.setRoute('/late.html', (req, res) => {
      res.end(`<body><x-outer id="outer"></x-outer></body>`);
    });
    await page.goto(`${server.baseUrl}/late.html`);
    await page.waitForLoad('DomContentLoaded');
    const { shadowRoots } = page.framesManager;
    const isolated = { isolateFromWebPageEnvironment: true };
    await page.mainFrame.evaluate(
      `ShadowRoots.noteHost(document.querySelector('#outer'))`,
      isolated,
    );
    expect(await shadowRoots.checkHosts(page.mainFrame)).toBe(0);
    // an element that stays undefined is not described on every check
    expect(await page.mainFrame.evaluate(`ShadowRoots.takeHosts().length`, isolated)).toBe(0);
    await page.evaluate(
      `customElements.define('x-outer', class extends HTMLElement {
        constructor() {
          super();
          this.attachShadow({ mode: 'closed' }).innerHTML = '<h2>late</h2>';
        }
      })`,
    );
    expect(await shadowRoots.checkHosts(page.mainFrame)).toBe(1);
  });
});
