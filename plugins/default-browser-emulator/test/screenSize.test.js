"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const Pool_1 = require("@stag-org/unblocked-agent/lib/Pool");
const unblocked_agent_testing_1 = require("@stag-org/unblocked-agent-testing");
const index_1 = require("../index");
const Viewports_1 = require("../lib/Viewports");
let koaServer;
let pool;
const logger = unblocked_agent_testing_1.TestLogger.forTest(module);
beforeEach(unblocked_agent_testing_1.Helpers.beforeEach);
beforeAll(async () => {
    pool = new Pool_1.default({ plugins: [index_1.default] });
    unblocked_agent_testing_1.Helpers.onClose(() => pool.close(), true);
    await pool.start();
    koaServer = await unblocked_agent_testing_1.Helpers.runKoaServer();
});
afterAll(unblocked_agent_testing_1.Helpers.afterAll);
afterEach(unblocked_agent_testing_1.Helpers.afterEach);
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
        const viewport = Viewports_1.default.getDefault({ width: 1536, height: 864, devicePixelRatio: 1.25 }, windowFraming);
        const agent = pool.createAgent({
            logger,
            options: { viewport },
        });
        unblocked_agent_testing_1.Helpers.needsClosing.push(agent);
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
            const viewport = Viewports_1.default.getDefault({ width: 1470, height: 956, devicePixelRatio: 2, colorDepth: 30, menuBarHeight: 33 }, windowFraming, random);
            expect(viewport.screenAvailTop).toBe(33);
            expect(viewport.screenAvailHeight).toBe(956 - 33);
            expect(viewport.positionY).toBeGreaterThanOrEqual(33);
            expect(viewport.positionY + viewport.windowHeight).toBeLessThanOrEqual(956);
            expect(viewport.positionX + viewport.windowWidth).toBeLessThanOrEqual(1470);
            expect(viewport.windowHeight - viewport.height).toBe(87);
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
        unblocked_agent_testing_1.Helpers.needsClosing.push(agent);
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
        unblocked_agent_testing_1.Helpers.needsClosing.push(agent);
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
const chromeMajor = Number(index_1.defaultBrowserEngine.version.major);
const isHeadedRun = !!process.env.ULX_DISPLAY_MODE && process.env.ULX_DISPLAY_MODE !== 'headless';
const windowPositionReachesEvents = isHeadedRun || chromeMajor >= 142;
const describeOnLinux = process.platform === 'linux' && windowPositionReachesEvents ? describe : describe.skip;
describeOnLinux('mouse events', () => {
    // a mouse event's screenX/Y less its clientX/Y is where the page's content area is on the screen (#107)
    async function readMouseOffsets(userAgentSelector) {
        const agent = pool.createAgent({ logger, customEmulatorConfig: { userAgentSelector } });
        unblocked_agent_testing_1.Helpers.needsClosing.push(agent);
        const page = await agent.newPage();
        await page.goto(`${koaServer.baseUrl}`);
        await page.evaluate(`(() => {
      window.mouseOffsets = new Promise(resolve => {
        document.addEventListener('mousemove', event => resolve({
          eventX: event.screenX - event.clientX,
          eventY: event.screenY - event.clientY,
          screenX, screenY, outerWidth, innerWidth, outerHeight, innerHeight,
        }), { once: true });
      });
    })()`);
        await page.devtoolsSession.send('Input.dispatchMouseEvent', {
            type: 'mouseMoved',
            x: 50,
            y: 60,
        });
        return await page.evaluate('window.mouseOffsets');
    }
    // pinned to the default Chrome: with another Chrome installed (the weekly older-Chrome runs) a selector without a
    // version picks any of them
    const chrome = `chrome >= ${chromeMajor} & chrome < ${chromeMajor + 1}`;
    it.each([
        ['Windows', `~ ${chrome} & windows = 11`],
        ['macOS', `~ ${chrome} & mac = 15`],
    ])('report the emulated window position for a %s profile', async (_name, selector) => {
        const offsets = [];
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
//# sourceMappingURL=screenSize.test.js.map