"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const ShutdownHandler_1 = require("@stag-org/commons/lib/ShutdownHandler");
const index_1 = require("@stag-org/hero-testing/index");
const index_2 = require("../index");
afterEach(index_1.Helpers.afterEach);
afterAll(index_1.Helpers.afterAll);
const errorEvents = ['uncaughtExceptionMonitor', 'unhandledRejection'];
const processEvents = process;
function coreShutdownCallbacks() {
    const registered = ShutdownHandler_1.default.onShutdownFns;
    return registered.filter(x => x.fn === index_2.default.shutdown).length;
}
// Core only installs its process error listeners outside tests
function startOutsideTestEnv() {
    const nodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
        // registerSignals runs before Core.start's first await
        return index_2.default.start();
    }
    finally {
        process.env.NODE_ENV = nodeEnv;
    }
}
// Core's shutdown state is static, and ShutdownHandler runs once per process: keep this test first
it('shuts down a restarted Core from the shutdown handler (#206)', async () => {
    const listenersBefore = errorEvents.map(event => processEvents.listeners(event));
    try {
        await startOutsideTestEnv();
        expect(coreShutdownCallbacks()).toBe(1);
        await index_2.default.shutdown();
        expect(index_2.default.instances.length).toBe(0);
        const restarted = await startOutsideTestEnv();
        index_1.Helpers.onClose(restarted.close);
        expect(coreShutdownCallbacks()).toBe(1);
        errorEvents.forEach((event, i) => {
            expect(processEvents.listenerCount(event)).toBe(listenersBefore[i].length + 1);
        });
        await ShutdownHandler_1.default.run();
        expect(index_2.default.instances.length).toBe(0);
    }
    finally {
        errorEvents.forEach((event, i) => {
            for (const listener of processEvents.listeners(event)) {
                if (!listenersBefore[i].includes(listener))
                    processEvents.off(event, listener);
            }
        });
    }
});
it('leaves no instance after an explicit shutdown, including after a restart (#206)', async () => {
    const cores = [new index_2.default(), new index_2.default(), new index_2.default(), new index_2.default()];
    index_1.Helpers.onClose(() => Promise.all(cores.map(x => x.close())));
    await index_2.default.shutdown();
    expect(index_2.default.instances.length).toBe(0);
    cores.push(await index_2.default.start());
    await index_2.default.shutdown();
    expect(index_2.default.instances.length).toBe(0);
    cores.push(await index_2.default.start());
    await Promise.all([index_2.default.shutdown(), index_2.default.shutdown()]);
    expect(index_2.default.instances.length).toBe(0);
});
//# sourceMappingURL=shutdown.test.js.map