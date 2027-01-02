import { BrowserUtils, Helpers, TestLogger } from '@stag-org/unblocked-agent-testing';
import {
  IInteractionStep,
  InteractionCommand,
} from '@stag-org/unblocked-specification/agent/interact/IInteractions';
import IViewport from '@stag-org/unblocked-specification/agent/browser/IViewport';
import { getLogo, ITestKoaServer } from '@stag-org/unblocked-agent-testing/helpers';
import {
  getClientRectFnName,
  getNodePointerFnName,
} from '@stag-org/unblocked-specification/agent/browser/IJsPathFunctions';
import { IElementRect } from '@stag-org/js-path';
import {
  LoadStatus,
  LocationStatus,
} from '@stag-org/unblocked-specification/agent/browser/Location';
import { Agent, Pool } from '@stag-org/unblocked-agent';
import HumanEmulator from '..';

let koaServer: ITestKoaServer;
let pool: Pool;
beforeAll(async () => {
  pool = new Pool({
    defaultBrowserEngine: BrowserUtils.defaultBrowserEngine,
    plugins: [HumanEmulator],
  });
  Helpers.onClose(() => pool.close(), true);
  await pool.start();

  HumanEmulator.minScrollVectorPoints = 2;
  HumanEmulator.maxMoveVectorPoints = 5;
  HumanEmulator.maxScrollIncrement = 1000;
  HumanEmulator.minScrollVectorPoints = 3;
  HumanEmulator.maxScrollVectorPoints = 5;
  HumanEmulator.maxDelayBetweenInteractions = 0;
  HumanEmulator.maxScrollDelayMillis = 0;
  koaServer = await Helpers.runKoaServer();
});
beforeEach(Helpers.beforeEach);
afterAll(Helpers.afterAll, 30e3);
afterEach(Helpers.afterEach);

async function createAgent(configuration?: { viewport: IViewport }): Promise<Agent> {
  const agent = pool.createAgent({ logger: TestLogger.forTest(module) });
  Helpers.needsClosing.push(agent);
  if (configuration) {
    const { viewport } = configuration;
    agent.hook({
      onNewPage(page) {
        return page.devtoolsSession
          .send('Emulation.setDeviceMetricsOverride', {
            width: viewport.width,
            height: viewport.height,
            deviceScaleFactor: 1,
            positionX: viewport.positionX,
            positionY: viewport.positionY,
            screenWidth: viewport.screenWidth,
            screenHeight: viewport.screenHeight,
            mobile: false,
          })
          .catch(() => null);
      },
    });
  }
  return agent;
}

describe('basic interaction tests', () => {
  it('executes basic click command', async () => {
    koaServer.get('/mouse', ctx => {
      ctx.body = `
      <body>
        <button>Test</button>
        <script>
          document.querySelector('button').addEventListener('click', event => {
            document.querySelector('button').classList.add('clicked');
          });
        </script>
      </body>
    `;
    });

    const agent = await createAgent();
    const page = await agent.newPage();
    await page.goto(`${koaServer.baseUrl}/mouse`);

    const spy = vi.spyOn<any, any>(page.mainFrame.interactor, 'playAllInteractions');
    await page.interact([
      {
        command: InteractionCommand.click,
        mousePosition: ['window', 'document', ['querySelector', 'button']],
      },
    ]);

    expect(spy).toHaveBeenCalledTimes(1);
    const interactGroups = spy.mock.calls[0][0] as IInteractionStep[][];
    expect(interactGroups).toHaveLength(1);
    expect(interactGroups[0]).toHaveLength(2);
    expect(interactGroups[0][0].command).toBe('scroll');

    const buttonClass = await page.execJsPath([
      'document',
      ['querySelector', 'button.clicked'],
      'classList',
    ]);
    expect(buttonClass.value).toStrictEqual({ 0: 'clicked' });
  });

  it('starts the first mouse move inside the page, not in its corner', async () => {
    koaServer.get('/first-move', ctx => {
      ctx.body = `<body style="height:100vh;margin:0"><script>
        window.moves = [];
        document.addEventListener('mousemove', event => moves.push(event.clientX));
      </script></body>`;
    });
    const agent = await createAgent();
    const page = await agent.newPage();
    await page.goto(`${koaServer.baseUrl}/first-move`);
    await page.interact([{ command: InteractionCommand.move, mousePosition: [10, 10] }]);
    const moves = await page.evaluate<number[]>('window.moves');
    expect(moves.at(-1)).toBe(10);
    expect(Math.max(...moves)).toBeGreaterThan(50);
  });

  it('leaves the mouse where an earlier interaction put it', async () => {
    const viewport = { width: 800, height: 600 };
    const helper = { viewportSize: viewport, createPointInRect: () => ({ x: 400, y: 300 }) } as any;
    const emulator = new HumanEmulator();
    const moved = { x: 20, y: 30 };
    await emulator.adjustStartingMousePoint(moved, helper);
    expect(moved).toEqual({ x: 20, y: 30 });
    const unmoved = { x: 0, y: 0 };
    await emulator.adjustStartingMousePoint(unmoved, helper);
    expect(unmoved).toEqual({ x: 400, y: 300 });
  });

  it('can click an XY coordinate off screen', async () => {
    koaServer.get('/point', ctx => {
      ctx.body = `<body>
        <div>
          <button style="margin-top:1500px">Test</button>
        </div>
        
        <script>
          document.querySelector('button').addEventListener('click', event => {
            document.querySelector('button').classList.add('clicked');
          });
        </script>
      </body>`;
    });

    const agent = await createAgent();
    const page = await agent.newPage();
    await page.goto(`${koaServer.baseUrl}/point`);
    await page.waitForLoad(LoadStatus.AllContentLoaded);

    const buttonRect = await page.execJsPath<IElementRect>([
      'document',
      ['querySelector', 'button'],
      [getClientRectFnName],
    ]);

    await expect(
      page.interact([
        {
          command: InteractionCommand.click,
          mousePosition: [buttonRect.value.x, buttonRect.value.y],
        },
      ]),
    ).resolves.toBeUndefined();

    const buttonClass = await page.execJsPath([
      'document',
      ['querySelector', 'button'],
      'classList',
    ]);
    expect(buttonClass.value).toStrictEqual({ 0: 'clicked' });
  });

  it('executes basic type command', async () => {
    koaServer.get('/input', ctx => {
      ctx.set('Content-Security-Policy', "script-src 'unsafe-eval'");
      ctx.body = `
      <body>
        <input type="text" />
      </body>
    `;
    });

    const agent = await createAgent();
    const page = await agent.newPage();

    await page.goto(`${koaServer.baseUrl}/input`);
    await page.waitForLoad(LocationStatus.PaintingStable);
    await page.execJsPath(['document', ['querySelector', 'input'], ['focus']]);
    await page.interact([
      {
        command: InteractionCommand.type,
        keyboardCommands: [{ string: 'Hello world!' }],
      },
    ]);
    const inputValue = await page.execJsPath(['document', ['querySelector', 'input'], 'value']);
    expect(inputValue.value).toBe('Hello world!');
  });

  it('should throw an error if a node cannot be found', async () => {
    const agent = await createAgent();
    const page = await agent.newPage();

    await page.goto(`${koaServer.baseUrl}/`);
    await expect(
      page.interact([
        {
          command: InteractionCommand.click,
          mousePosition: ['document', ['querySelector', 'not-there']],
        },
      ]),
    ).rejects.toThrow('Element does not exist');
  });

  it('moves over a select box to simulate clicking an option', async () => {
    const agent = await createAgent();
    const page = await agent.newPage();
    koaServer.get('/click-option', ctx => {
      ctx.body = `
      <body>
        <div style="margin-top:1500px">
          <select onchange="changed()" onmouseenter="mousedOver = true">
            <option id="option1">1</option>
            <option id="option2">2</option>
          </select>
        </div>
        <script>
          let didChangeOption = false;
          let mousedOver= false;
          function changed() {
            didChangeOption = true;
          }
        </script>
      </body>
    `;
    });

    await page.goto(`${koaServer.baseUrl}/click-option`);
    await page.waitForLoad(LoadStatus.DomContentLoaded);
    await expect(
      page.interact([
        {
          command: InteractionCommand.click,
          mousePosition: ['document', ['querySelector', '#option1']],
        },
      ]),
    ).resolves.toBeUndefined();

    await expect(page.evaluate<boolean>('didChangeOption')).resolves.toEqual(true);
    await expect(page.evaluate<boolean>('mousedOver')).resolves.toEqual(true);
  });

  it('should be able to click elements off screen', async () => {
    koaServer.get('/longpage', ctx => {
      ctx.body = `
      <body>
        <div style="height:500px">
          <button id="button-1" onclick="click1(event)">Test</button>
        </div>
        <div style="margin-top:1100px; flex: content; justify-content: center">
          <button id="button-2" onclick="click2()" style="width: 30px; height: 20px;">Test 2</button>
        </div>
        <div style="margin-top:2161px; float:right;clear:both: width:20px; height: 20px;">
          <button id="button-3" onclick="click3()">Test 3</button>
        </div>
        <script>
          let lastClicked = '';
          function click1(ev) {
            lastClicked = 'click1' + (ev.isTrusted ? '' : '!!untrusted');
          }
          function click2() {
            lastClicked = 'click2';
          }
          function click3() {
            lastClicked = 'click3';
          }
        </script>
      </body>
    `;
    });

    const agent = await createAgent({
      viewport: {
        width: 1920,
        height: 1080,
        screenWidth: 1920,
        screenHeight: 1080,
        positionX: 0,
        positionY: 0,
      },
    });
    const page = await agent.newPage();
    await page.goto(`${koaServer.baseUrl}/longpage`);
    await page.waitForLoad('DomContentLoaded');

    const click = async (selector: string) => {
      await page.interact([
        {
          command: InteractionCommand.click,
          mousePosition: ['window', 'document', ['querySelector', selector]],
        },
      ]);
      return await page.evaluate('lastClicked');
    };

    let lastClicked = await click('#button-1');
    expect(lastClicked).toBe('click1');

    lastClicked = await click('#button-2');
    expect(lastClicked).toBe('click2');

    lastClicked = await click('#button-3');
    expect(lastClicked).toBe('click3');

    lastClicked = await click('#button-1');
    expect(lastClicked).toBe('click1');
  }, 60e3);

  it('should scroll around obstructions', async () => {
    koaServer.get('/obstructions', ctx => {
      ctx.body = `
      <body>
        <button id="button-2" onclick="click2()" style="width: 150px; margin-top: 150px; height: 30px;display:block">Test 2</button>
        <div style="height:1200px; position: relative;margin-bottom: 150px">
           <button id="button-3" onclick="click3()" style="position:absolute; top: 0; width: 150px;height: 30px;display:block">Test 3</button>
           <button id="button-1" onclick="click1()" style="position:absolute; bottom: 30px; width: 150px;height: 30px;display:block">Test 1</button>
        </div>
         
        <div id="top-obstruction" style="position: fixed; width: 100%; top: 0; height: 150px;background: red; z-index: 2">Overlay</div>
        <div id="bottom-obstruction" style="position: fixed; width: 100%; bottom: 0; height: 150px;background: blue; z-index: 2">Overlay</div>
        
        <script>
          let lastClicked = '';
          function click1() {
            lastClicked = 'click1';
          }
          function click2() {
            lastClicked = 'click2';
          }
          function click3() {
            lastClicked = 'click3';
          }
        </script>
      </body>
    `;
    });

    const agent = await createAgent({
      viewport: {
        width: 1920,
        height: 1080,
        screenWidth: 1920,
        screenHeight: 1080,
        positionX: 0,
        positionY: 0,
      },
    });
    const page = await agent.newPage();

    await page.goto(`${koaServer.baseUrl}/obstructions`);

    const click = async (selector: string) => {
      await page.interact([
        {
          command: InteractionCommand.click,
          mousePosition: ['window', 'document', ['querySelector', selector]],
        },
      ]);
      return await page.evaluate('lastClicked');
    };

    let lastClicked = await click('#button-1');
    expect(lastClicked).toBe('click1');

    lastClicked = await click('#button-2');
    expect(lastClicked).toBe('click2');

    lastClicked = await click('#button-3');
    expect(lastClicked).toBe('click3');
  }, 20e3);

  it('should be able to click elements that move on load', async () => {
    koaServer.get('/img.png', async ctx => {
      ctx.set('Content-Type', 'image/png');
      await new Promise(resolve => setTimeout(resolve, 50));
      ctx.body = getLogo();
    });

    // test putting next to an image that will only space after it loads
    koaServer.get('/move-on-load', ctx => {
      ctx.body = `
      <body>
          <div style="height: 1800px"></div>
          <div>
            <img src="/img.png" />
            <img src="/img.png?test=1" />
            <img src="/img.png?test=3" />
            <button onclick="clickit()" id="button-1">Click me</button>
        </div>
        <script>

          let lastClicked = '';
          function clickit() {
            lastClicked = 'clickedit';
          }
        </script>
      </body>
    `;
    });

    const agent = await createAgent();
    const page = await agent.newPage();
    const interactor = page.mainFrame.interactor;
    const originalFn = interactor.lookupBoundingRect.bind(interactor);
    const lookupSpy = vi.spyOn(interactor, 'lookupBoundingRect');
    lookupSpy.mockImplementationOnce(async mousePosition => {
      const data = await originalFn(mousePosition);
      data.y -= 500;
      return data;
    });

    await page.goto(`${koaServer.baseUrl}/move-on-load`);
    await page.interact([
      {
        command: InteractionCommand.click,
        mousePosition: ['window', 'document', ['querySelector', '#button-1']],
      },
    ]);
    expect(lookupSpy.mock.calls.length).toBeGreaterThanOrEqual(2);
    const lastClicked = await page.evaluate('lastClicked');
    expect(lastClicked).toBe('clickedit');
  });

  it('will not click the wrong element', async () => {
    koaServer.get('/wrong-element', ctx => {
      ctx.body = `
      <body>
          <div style="position: relative; margin-top:1400px">
            <button id="button-1" onmousedown="clickit('down')" onmouseup="clickit('up')"  style="width:100px;top:0;left:0;position: absolute;">Click me</button>
            <button id="button-2" onmousedown="clickit2()" style="width:100px;top:0;left:0;position: absolute;">Click me</button>
        </div>
        <script>

          let lastClicked = '';
          function clickit(where) {
            lastClicked = 'wrongone-' + where;
          }
          function clickit2() {
            lastClicked = 'rightone';
          }
        </script>
      </body>
    `;
    });

    const agent = await createAgent();
    const page = await agent.newPage();

    const mouseDown = page.mouse.down.bind(page.mouse);
    const mouseSpy = vi.spyOn(page.mouse, 'down');
    mouseSpy.mockImplementationOnce(async key => {
      await page.evaluate('document.querySelector("#button-2").remove()');
      return await mouseDown(key);
    });

    await page.goto(`${koaServer.baseUrl}/wrong-element`);
    await expect(
      page.interact([
        {
          command: InteractionCommand.click,
          mousePosition: ['window', 'document', ['querySelector', '#button-2']],
        },
      ]),
    ).rejects.toThrow();
    const lastClicked = await page.evaluate('lastClicked');
    expect(lastClicked).toBe('');
  });

  it('should be able to click elements that are replaced', async () => {
    // test putting next to an image that will only space after it loads
    koaServer.get('/replace-node', ctx => {
      ctx.body = `
      <body>
          <div id="app" style="height: 2700px">&nbsp;</div>
          <ul id="test"><li class="class1">Li 1</li></ul>
        <script>
          
          let hasrun = false;
          document.querySelector('#app').addEventListener('mouseleave', () => {
             if (hasrun) return;
             hasrun = true;
             
             document.querySelector('#test').remove();
             const replaceNodes = document.createElement('ul');
             replaceNodes.id = 'test';
             replaceNodes.innerHTML = "<li class=class1>Li 1</li>";
             document.body.append(replaceNodes);
          })
        </script>
      </body>
    `;
    });

    const agent = await createAgent();
    const page = await agent.newPage();
    const interactor = page.mainFrame.interactor;
    const reloadSpy = vi.spyOn(interactor, 'reloadJsPath');
    await page.goto(`${koaServer.baseUrl}/replace-node`);
    await page.waitForLoad(LocationStatus.PaintingStable);

    const ul = await page.execJsPath([
      'document',
      ['querySelector', '#test'],
      [getNodePointerFnName],
    ]);
    // if node is exact, expect it to say that element is now gone
    await expect(
      page.interact([
        {
          command: InteractionCommand.click,
          mousePosition: [ul.nodePointer!.id, ['querySelector', '.class1']],
          verification: 'exactElement',
        },
      ]),
    ).rejects.toThrow(`element isn't connected to the DOM`);
    // should not try to reload
    expect(reloadSpy).toHaveBeenCalledTimes(0);

    await expect(
      page.interact([
        {
          command: InteractionCommand.click,
          mousePosition: [ul.nodePointer!.id, ['querySelector', '.class1']],
          verification: 'elementAtPath',
        },
      ]),
    ).resolves.toBeUndefined();
    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });

  it('should be able to click an element without verification', async () => {
    koaServer.get('/no-verify', ctx => {
      ctx.body = `
      <body>
          <div id="app" style="height: 2700px">&nbsp;</div>
          <ul id="test"><li class="class1">Li 1</li></ul>
        <script>
          
          let hasrun = false;
          document.querySelector('#app').addEventListener('mouseleave', () => {
             if (hasrun) return;
             hasrun = true;
             document.querySelector('#test').remove();
          })
        </script>
      </body>
    `;
    });

    const agent = await createAgent();
    const page = await agent.newPage();
    const jsPathExecSpy = vi.spyOn(page.mainFrame.jsPath, 'exec');
    await page.goto(`${koaServer.baseUrl}/no-verify`);

    await expect(
      page.interact([
        {
          command: InteractionCommand.scroll,
          mousePosition: [0, 1400],
        },
      ]),
    ).resolves.toBeUndefined();

    const ul = await page.execJsPath([
      'document',
      ['querySelector', '#test'],
      [getClientRectFnName],
    ]);
    // if node is exact, expect it to say that element is now gone
    await expect(
      page.interact([
        {
          command: InteractionCommand.click,
          mousePosition: [ul.nodePointer!.id],
          verification: 'none',
        },
      ]),
    ).resolves.toBeUndefined();
    // should only make one dom call
    expect(jsPathExecSpy).toHaveBeenCalledTimes(1);
  }, 20e3);

  it('should cancel pending interactions after a page clears', async () => {
    koaServer.get('/redirect-on-move', ctx => {
      ctx.body = `
      <body>
          <div style="height: 1000px"></div>
          <div><button id="button-1">Click me</button></div>
        <script>
            document.addEventListener('mousemove', () => {
               window.location = '${koaServer.baseUrl}/';
            }, { once: true })
        </script>
      </body>
    `;
    });

    const agent = await createAgent();
    const page = await agent.newPage();
    await page.goto(`${koaServer.baseUrl}/redirect-on-move`);
    await page.waitForLoad('DomContentLoaded');
    await page.interact([
      {
        command: 'move',
        mousePosition: [1, 10],
      },
      {
        command: InteractionCommand.click,
        mousePosition: ['window', 'document', ['querySelector', '#button-1']],
      },
    ]);

    await page.mainFrame.waitForLocation('change');
    const url = page.mainFrame.url;
    expect(url).toBe(`${koaServer.baseUrl}/`);
  });
});

describe('scrolling and choosing a point', () => {
  const viewport = {
    width: 1000,
    height: 600,
    screenWidth: 1000,
    screenHeight: 600,
    positionX: 0,
    positionY: 0,
  };

  async function openPage(path: string, body: string, frameBody?: string) {
    const record = `<script>
      window.clicks = [];
      document.addEventListener('click', event => clicks.push(event.target.id));
    </script>`;
    const html = (content: string): string => `<!DOCTYPE html>${record}${content}`;
    koaServer.get(path, ctx => {
      ctx.body = html(body);
    });
    if (frameBody) {
      koaServer.get(`${path}-frame`, ctx => {
        ctx.body = html(frameBody);
      });
    }
    const agent = await createAgent({ viewport });
    const page = await agent.newPage();
    await page.goto(`${koaServer.baseUrl}${path}`);
    await page.waitForLoad(LoadStatus.AllContentLoaded);
    return page;
  }

  const clickOn = (selector: string): IInteractionStep => ({
    command: InteractionCommand.click,
    mousePosition: ['document', ['querySelector', selector]],
  });
  const clickAt = (x: number, y: number): IInteractionStep => ({
    command: InteractionCommand.click,
    mousePosition: [x, y],
  });

  it('clicks an offscreen XY coordinate on a page that is already scrolled', async () => {
    const page = await openPage(
      '/xy-scrolled',
      `<body style="margin:0;height:6000px">
        <button id="target" style="position:absolute;left:80px;top:3480px;width:60px;height:40px">A</button>
      </body>`,
    );
    await page.evaluate('window.scrollTo(0, 2000)');
    await page.interact([clickAt(100, 1500)]);
    expect(await page.evaluate('clicks')).toEqual(['target']);
  });

  it('clicks several offscreen XY coordinates in one interaction, clear of a fixed header', async () => {
    const page = await openPage(
      '/xy-several',
      `<body style="margin:0;height:6000px">
        <div id="header" style="position:fixed;top:0;width:100%;height:80px;background:red;z-index:2"></div>
        <button id="first" style="position:absolute;left:80px;top:1980px;width:60px;height:40px">A</button>
        <button id="second" style="position:absolute;left:80px;top:2080px;width:60px;height:40px">B</button>
      </body>`,
    );
    await page.interact([clickAt(100, 2000)], [clickAt(100, 2100)]);
    expect(await page.evaluate('clicks')).toEqual(['first', 'second']);
  });

  it('scrolls an element out from under a fixed footer on a scrolled page', async () => {
    const page = await openPage(
      '/under-footer',
      `<body style="margin:0;height:6000px">
        <button id="target" style="position:absolute;left:80px;top:1060px;width:100px;height:20px">A</button>
        <div id="footer" style="position:fixed;bottom:0;width:100%;height:60px;background:blue;z-index:2"></div>
      </body>`,
    );
    await page.evaluate('window.scrollTo(0, 500)');
    await page.interact([clickOn('#target')]);
    expect(await page.evaluate('clicks')).toEqual(['target']);
  });

  it('scrolls an element out from under a fixed header without leaving its part of the page', async () => {
    const page = await openPage(
      '/under-header',
      `<body style="margin:0;height:9000px">
        <div id="header" style="position:fixed;top:0;width:100%;height:90px;background:red;z-index:2"></div>
        <button id="target" style="position:absolute;left:80px;top:5030px;width:100px;height:20px">A</button>
        <script>
          window.lowestScroll = 5000;
          document.addEventListener('scroll', () => {
            lowestScroll = Math.min(lowestScroll, scrollY || 5000);
          });
        </script>
      </body>`,
    );
    await page.evaluate('window.scrollTo(0, 5000)');
    await page.interact([clickOn('#target')]);
    expect(await page.evaluate('clicks')).toEqual(['target']);
    expect(await page.evaluate('lowestScroll')).toBeGreaterThan(4800);
  });

  it('clicks the visible part of an element taller than the viewport', async () => {
    const page = await openPage(
      '/tall',
      `<body style="margin:0"><div id="target" style="height:3000px;background:#eee"></div></body>`,
    );
    await page.interact([clickOn('#target')]);
    expect(await page.evaluate('clicks')).toEqual(['target']);
  });

  it('scrolls inside an iframe while the pointer is over the main page', async () => {
    const page = await openPage(
      '/frame-scroll',
      `<body style="margin:0;height:3000px">
        <iframe src="/frame-scroll-frame" style="display:block;margin:200px 0 0 300px;width:400px;height:300px;border:0"></iframe>
      </body>`,
      `<body style="margin:0;height:2000px">
        <button id="target" style="position:absolute;left:80px;top:900px;width:100px;height:30px">A</button>
      </body>`,
    );
    await page.mouse.move(50, 50);
    const frame = page.frames.find(x => x.parentId)!;
    await frame.interact([clickOn('#target')]);
    expect(await frame.evaluate('clicks')).toEqual(['target']);
    expect(await page.evaluate('scrollY')).toBe(0);
  });

  it("brings an iframe below the main page's fold into view", async () => {
    const page = await openPage(
      '/frame-below',
      `<body style="margin:0;height:5000px">
        <iframe src="/frame-below-frame" style="display:block;margin:2000px 0 0 300px;width:400px;height:300px;border:0"></iframe>
      </body>`,
      `<body style="margin:0">
        <button id="target" style="position:absolute;left:80px;top:50px;width:100px;height:30px">A</button>
      </body>`,
    );
    await page.mouse.move(50, 50);
    const frame = page.frames.find(x => x.parentId)!;
    await frame.interact([clickOn('#target')]);
    expect(await frame.evaluate('clicks')).toEqual(['target']);
  });

  it("scrolls an element out from under an iframe's own fixed footer", async () => {
    const page = await openPage(
      '/frame-footer',
      `<body style="margin:0">
        <iframe src="/frame-footer-frame" style="display:block;margin:200px 0 0 300px;width:400px;height:300px;border:0"></iframe>
      </body>`,
      `<body style="margin:0;height:2000px">
        <button id="target" style="position:absolute;left:80px;top:260px;width:100px;height:20px">A</button>
        <div id="footer" style="position:fixed;bottom:0;width:100%;height:60px;background:blue;z-index:2"></div>
      </body>`,
    );
    await page.mouse.move(50, 50);
    const frame = page.frames.find(x => x.parentId)!;
    await frame.interact([clickOn('#target')]);
    expect(await frame.evaluate('clicks')).toEqual(['target']);
  });

  it('brings an element inside a nested scroll container into view', async () => {
    const page = await openPage(
      '/nested-scroll',
      `<body style="margin:0;height:100vh;overflow:hidden">
        <main style="height:100vh;overflow:auto">
          <div style="height:1500px"></div>
          <button id="target" style="width:100px;height:30px">A</button>
          <div style="height:500px"></div>
        </main>
      </body>`,
    );
    await page.interact([clickOn('#target')]);
    expect(await page.evaluate('clicks')).toEqual(['target']);
  });
});
