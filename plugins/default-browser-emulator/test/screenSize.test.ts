import Pool from '@stag-org/unblocked-agent/lib/Pool';
import { Helpers, TestLogger } from '@stag-org/unblocked-agent-testing';
import { ITestKoaServer } from '@stag-org/unblocked-agent-testing/helpers';
import BrowserEmulator, { defaultBrowserEngine } from '../index';
import Viewports from '../lib/Viewports';

let koaServer: ITestKoaServer;
let pool: Pool;

const logger = TestLogger.forTest(module);

beforeEach(Helpers.beforeEach);
beforeAll(async () => {
  pool = new Pool({ plugins: [BrowserEmulator] });
  Helpers.onClose(() => pool.close(), true);
  await pool.start();
  koaServer = await Helpers.runKoaServer();
});
afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

describe('basic Screen emulation tests', () => {
  it('should set the proper viewport size', async () => {
    const windowFraming = {
      screenGapLeft: 0,
      screenGapTop: 0,
      screenGapRight: 0,
      screenGapBottom: 0,
      frameBorderWidth: 0,
      frameBorderHeight: 0,
    };
    const viewport = Viewports.getDefault(
      { width: 1536, height: 864, devicePixelRatio: 1.25 },
      windowFraming,
    );
    const agent = pool.createAgent({
      logger,
      options: { viewport },
    });
    Helpers.needsClosing.push(agent);

    const page = await agent.newPage();
    await page.goto(`${koaServer.baseUrl}`);
    const screenWidth = await page.evaluate('screen.width');
    expect(screenWidth).toBe(viewport.screenWidth);
    const screenHeight = await page.evaluate('screen.height');
    expect(screenHeight).toBe(viewport.screenHeight);

    const screenX = await page.evaluate('screenX');
    expect(screenX).toBe(viewport.positionX);
    const screenY = await page.evaluate('screenY');
    expect(screenY).toBe(viewport.positionY);

    const innerWidth = await page.evaluate('innerWidth');
    expect(innerWidth).toBe(viewport.width);
    const innerHeight = await page.evaluate('innerHeight');
    expect(innerHeight).toBe(viewport.height);
    expect(await page.evaluate('devicePixelRatio')).toBe(1.25);
    expect(await page.evaluate('outerWidth')).toBe(viewport.windowWidth);
    expect(await page.evaluate('outerHeight')).toBe(viewport.windowHeight);
  });

  it('should fit the window inside the available screen', () => {
    const windowFraming = {
      screenGapLeft: 0,
      screenGapTop: 30,
      screenGapRight: 0,
      screenGapBottom: 0,
      frameBorderWidth: 0,
      frameBorderHeight: 87,
    };
    for (const random of [() => 0, () => 0.5, () => 0.9999]) {
      const viewport = Viewports.getDefault(
        { width: 1470, height: 956, devicePixelRatio: 2, colorDepth: 30, menuBarHeight: 33 },
        windowFraming,
        random,
      );
      expect(viewport.screenAvailTop).toBe(33);
      expect(viewport.screenAvailHeight).toBe(956 - 33);
      expect(viewport.positionY).toBeGreaterThanOrEqual(33);
      expect(viewport.positionY! + viewport.windowHeight!).toBeLessThanOrEqual(956);
      expect(viewport.positionX! + viewport.windowWidth!).toBeLessThanOrEqual(1470);
      expect(viewport.windowHeight! - viewport.height).toBe(87);
      expect(viewport.deviceScaleFactor).toBe(2);
      expect(viewport.colorDepth).toBe(30);
    }
  });

  it('should support Media Queries', async () => {
    const agent = pool.createAgent({
      logger,
      options: {
        viewport: {
          width: 200,
          height: 200,
          screenWidth: 200,
          screenHeight: 200,
          positionY: 0,
          positionX: 0,
        },
      },
    });
    Helpers.needsClosing.push(agent);

    const page = await agent.newPage();
    expect(await page.evaluate(`matchMedia('(min-device-width: 100px)').matches`)).toBe(true);
    expect(await page.evaluate(`matchMedia('(min-device-width: 300px)').matches`)).toBe(false);
    expect(await page.evaluate(`matchMedia('(max-device-width: 100px)').matches`)).toBe(false);
    expect(await page.evaluate(`matchMedia('(max-device-width: 300px)').matches`)).toBe(true);
    expect(await page.evaluate(`matchMedia('(device-width: 500px)').matches`)).toBe(false);
    expect(await page.evaluate(`matchMedia('(device-width: 200px)').matches`)).toBe(true);

    expect(await page.evaluate(`matchMedia('(min-device-height: 100px)').matches`)).toBe(true);
    expect(await page.evaluate(`matchMedia('(min-device-height: 300px)').matches`)).toBe(false);
    expect(await page.evaluate(`matchMedia('(max-device-height: 100px)').matches`)).toBe(false);
    expect(await page.evaluate(`matchMedia('(max-device-height: 300px)').matches`)).toBe(true);
    expect(await page.evaluate(`matchMedia('(device-height: 500px)').matches`)).toBe(false);
    expect(await page.evaluate(`matchMedia('(device-height: 200px)').matches`)).toBe(true);
  });

  it('should emulate the hover media feature', async () => {
    const agent = pool.createAgent({ logger });
    Helpers.needsClosing.push(agent);

    const page = await agent.newPage();
    expect(await page.evaluate(`matchMedia('(hover: none)').matches`)).toBe(false);
    expect(await page.evaluate(`matchMedia('(hover: hover)').matches`)).toBe(true);
    expect(await page.evaluate(`matchMedia('(any-hover: none)').matches`)).toBe(false);
    expect(await page.evaluate(`matchMedia('(any-hover: hover)').matches`)).toBe(true);
    expect(await page.evaluate(`matchMedia('(pointer: coarse)').matches`)).toBe(false);
    expect(await page.evaluate(`matchMedia('(pointer: fine)').matches`)).toBe(true);
    expect(await page.evaluate(`matchMedia('(any-pointer: coarse)').matches`)).toBe(false);
    expect(await page.evaluate(`matchMedia('(any-pointer: fine)').matches`)).toBe(true);
  });
});

// Hero moves Chrome's real window only on Linux (realWindowPosition). Headless Chrome before 142 puts the content area
// at (0, 0) of the screen whatever the window's bounds (measured on 135 and 141), so there is nothing to move on the
// weekly Chrome 130 and 135 runs; MIGRATING.md says so.
const chromeMajor = Number(defaultBrowserEngine!.version.major);
const isHeadedRun = !!process.env.ULX_DISPLAY_MODE && process.env.ULX_DISPLAY_MODE !== 'headless';
const windowPositionReachesEvents = isHeadedRun || chromeMajor >= 142;
const describeOnLinux =
  process.platform === 'linux' && windowPositionReachesEvents ? describe : describe.skip;

describeOnLinux('mouse events', () => {
  // a mouse event's screenX/Y less its clientX/Y is where the page's content area is on the screen (#107)
  interface IMouseOffsets {
    eventX: number;
    eventY: number;
    screenX: number;
    screenY: number;
    outerWidth: number;
    innerWidth: number;
    outerHeight: number;
    innerHeight: number;
  }

  async function readMouseOffsets(userAgentSelector: string): Promise<IMouseOffsets> {
    const agent = pool.createAgent({ logger, customEmulatorConfig: { userAgentSelector } });
    Helpers.needsClosing.push(agent);
    const page = await step('newPage', agent.newPage());
    await step('goto', page.goto(`${koaServer.baseUrl}`));
    await step(
      'add the listener',
      page.evaluate(`(() => {
        window.mouseOffsets = new Promise(resolve => {
          document.addEventListener('mousemove', event => resolve({
            eventX: event.screenX - event.clientX,
            eventY: event.screenY - event.clientY,
            screenX, screenY, outerWidth, innerWidth, outerHeight, innerHeight,
          }), { once: true });
        });
      })()`),
    );
    // a headed Chrome drops input sent to a new document before its first frame (PR 109)
    await step('waitForInputReady', page.waitForInputReady());
    const move = (x: number, y: number): Promise<any> =>
      page.devtoolsSession.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await step('dispatch the move', move(50, 60));
    const offsets = await step(
      'wait for the mousemove event',
      page.evaluate<IMouseOffsets | null>(`Promise.race([
        window.mouseOffsets,
        new Promise(resolve => setTimeout(() => resolve(null), 5000)),
      ])`),
    );
    if (offsets) return offsets;
    // #319: say whether the page lost that one event or stopped taking input altogether
    await step('dispatch a second move', move(70, 80));
    const state = await step(
      'read the page state',
      page.evaluate(`Promise.race([window.mouseOffsets, new Promise(r => setTimeout(r, 5000))]).then(event => ({
        secondMoveArrived: !!event,
        visibilityState: document.visibilityState,
        hasFocus: document.hasFocus(),
        paints: performance.getEntriesByType('paint').map(entry => entry.name),
      }))`),
    );
    throw new Error(`no mousemove event within 5 s of the move (#319): ${JSON.stringify(state)}`);
  }

  // each step gets its own limit, so a hang names the step instead of using up the test's (#319)
  async function step<T>(name: string, promise: Promise<T>, timeoutMs = 15e3): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(
        () => reject(new Error(`${name} took over ${timeoutMs} ms (#319)`)),
        timeoutMs,
      );
    });
    try {
      return await Promise.race([promise, timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  // pinned to the default Chrome: with another Chrome installed (the weekly older-Chrome runs) a selector without a
  // version picks any of them
  const chrome = `chrome >= ${chromeMajor} & chrome < ${chromeMajor + 1}`;
  it.each([
    ['Windows', `~ ${chrome} & windows = 11`],
    ['macOS', `~ ${chrome} & mac = 15`],
  ])('report the emulated window position for a %s profile', async (_name, selector) => {
    const offsets: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      const read = await readMouseOffsets(selector);
      // Windows: a side frame, also at the bottom; macOS: none
      const sideFrame = Math.floor((read.outerWidth - read.innerWidth) / 2);
      expect(read.eventX).toBe(read.screenX + sideFrame);
      expect(read.eventY).toBe(read.screenY + read.outerHeight - read.innerHeight - sideFrame);
      offsets.push(`${read.eventX},${read.eventY}`);
    }
    // each session's window has its own place
    expect(new Set(offsets).size).toBeGreaterThan(1);
  });
});
