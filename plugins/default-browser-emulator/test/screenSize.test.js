"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const Pool_1 = require("@stag-org/unblocked-agent/lib/Pool");
const unblocked_agent_testing_1 = require("@ulixee/unblocked-agent-testing");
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
//# sourceMappingURL=screenSize.test.js.map