"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const Resolvable_1 = require("@stag-org/commons/lib/Resolvable");
const index_1 = require("@stag-org/hero-testing/index");
const index_2 = require("../index");
afterEach(index_1.Helpers.afterEach);
afterEach(() => jest.restoreAllMocks());
afterAll(index_1.Helpers.afterAll);
// admission, cancellation and release, with room for one session
async function startCoreWithOneSlot() {
    const core = new index_2.default({ maxConcurrentClientCount: 1, disableSessionPersistence: true });
    index_1.Helpers.onClose(core.close);
    await core.start();
    return core;
}
async function within(promise, millis) {
    let timeout;
    const expired = new Promise(resolve => {
        timeout = setTimeout(() => resolve('still waiting'), millis);
    });
    return await Promise.race([promise, expired]).finally(() => clearTimeout(timeout));
}
describe('session lifecycle with one session slot', () => {
    it('counts a browserless session against the session limit, without a browser slot (#190)', async () => {
        const core = await startCoreWithOneSlot();
        const first = core.addConnection();
        const second = core.addConnection();
        index_1.Helpers.onClose(() => first.disconnect());
        index_1.Helpers.onClose(() => second.disconnect());
        await expect(first.createSession({ mode: 'browserless' })).resolves.toHaveProperty('sessionId');
        const secondSession = second.createSession({ mode: 'browserless' });
        await expect(within(secondSession, 500)).resolves.toBe('still waiting');
        expect(core.pool.activeAgentsCount).toBe(1);
        await first.disconnect();
        await expect(within(secondSession, 10e3)).resolves.toHaveProperty('sessionId');
        expect(core.pool.activeAgentsCount).toBe(1);
        expect(core.pool.browsersById.size).toBe(0);
        await second.disconnect();
        expect(core.pool.activeAgentsCount).toBe(0);
    });
    it('rolls back a session whose directory is refused, so its id can be used again (#187)', async () => {
        const core = await startCoreWithOneSlot();
        const connection = core.addConnection();
        index_1.Helpers.onClose(() => connection.disconnect());
        await expect(connection.createSession({ sessionId: 'rollback-directory', sessionDbDirectory: '../..' })).rejects.toThrow("must be inside Core's data directory");
        expect(index_2.Session.get('rollback-directory')?.id).toBeUndefined();
        await expect(connection.createSession({ sessionId: 'rollback-directory', mode: 'browserless' })).resolves.toHaveProperty('sessionId', 'rollback-directory');
    });
    it('rolls back a session whose browser fails to launch, so its id can be used again (#187)', async () => {
        const core = await startCoreWithOneSlot();
        const connection = core.addConnection();
        index_1.Helpers.onClose(() => connection.disconnect());
        const logSubscriptions = global.UlxSubscriptions.size;
        jest
            .spyOn(core.pool, 'getBrowser')
            .mockRejectedValueOnce(new Error('Simulated browser launch failure'));
        await expect(connection.createSession({ sessionId: 'rollback-launch' })).rejects.toThrow('Simulated browser launch failure');
        expect(index_2.Session.get('rollback-launch')?.id).toBeUndefined();
        expect(global.UlxSubscriptions.size).toBe(logSubscriptions);
        expect(core.pool.activeAgentsCount).toBe(0);
        expect(core.pool.agentsById.size).toBe(0);
        await expect(connection.createSession({ sessionId: 'rollback-launch', mode: 'browserless' })).resolves.toHaveProperty('sessionId', 'rollback-launch');
    });
    it('releases the slot of a session whose first tab fails after the browser opens (#187)', async () => {
        const core = await startCoreWithOneSlot();
        const first = core.addConnection();
        const second = core.addConnection();
        index_1.Helpers.onClose(() => first.disconnect());
        index_1.Helpers.onClose(() => second.disconnect());
        jest
            .spyOn(index_2.Session.prototype, 'createTab')
            .mockRejectedValueOnce(new Error('Simulated createTab failure'));
        await expect(first.createSession({ sessionId: 'rollback-tab' })).rejects.toThrow('Simulated createTab failure');
        // no cleanup by the test or the first client: the second client must get the only slot
        await expect(within(second.createSession(), 20e3)).resolves.toHaveProperty('tabId');
        expect(index_2.Session.get('rollback-tab')?.id).toBeUndefined();
        expect(core.pool.activeAgentsCount).toBe(1);
    });
    it('closes a session whose client disconnected while it was created (#185)', async () => {
        const core = await startCoreWithOneSlot();
        const first = core.addConnection();
        const second = core.addConnection();
        index_1.Helpers.onClose(() => first.disconnect());
        index_1.Helpers.onClose(() => second.disconnect());
        // hold the first session after its browser and first tab are open
        const tabCreated = new Resolvable_1.default();
        const resume = new Resolvable_1.default();
        index_1.Helpers.onClose(() => resume.resolve());
        const createTab = index_2.Session.prototype.createTab;
        jest.spyOn(index_2.Session.prototype, 'createTab').mockImplementationOnce(async function () {
            const tab = await createTab.call(this);
            tabCreated.resolve();
            await resume.promise;
            return tab;
        });
        const creating = first.createSession({ sessionId: 'late-session' }).then(() => 'created', (error) => error.message);
        await tabCreated.promise;
        await first.disconnect();
        resume.resolve();
        // no cleanup by the test or the first client: the second client must get the only slot
        await expect(within(second.createSession(), 20e3)).resolves.toHaveProperty('tabId');
        await expect(creating).resolves.toBe('Connection closed');
        expect(index_2.Session.get('late-session')?.id).toBeUndefined();
        expect(core.pool.activeAgentsCount).toBe(1);
    });
});
describe('a session that fails while it is built', () => {
    it('releases its id, logs and pool slot, so the id can be used again', async () => {
        const core = await startCoreWithOneSlot();
        const connection = core.addConnection();
        index_1.Helpers.onClose(() => connection.disconnect());
        // no browser matches this user agent selector, so the session fails once its id is taken
        await expect(connection.createSession({ sessionId: 'rollback-build', userAgent: '~ chrome = 1' })).rejects.toThrow();
        expect(index_2.Session.get('rollback-build')).toBeUndefined();
        expect(core.pool.activeAgentsCount).toBe(0);
        await expect(connection.createSession({ sessionId: 'rollback-build', mode: 'browserless' })).resolves.toHaveProperty('sessionId', 'rollback-build');
    });
});
//# sourceMappingURL=sessionLifecycle.test.js.map