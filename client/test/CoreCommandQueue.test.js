"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const CoreCommandQueue_1 = require("../lib/CoreCommandQueue");
const CallsiteLocator_1 = require("../lib/CallsiteLocator");
test('commands sent from outside an intercept still reach Core (#210)', async () => {
    const sent = [];
    const connection = {
        disconnectAction: null,
        sendRequest: async ({ command }) => {
            sent.push(command);
            return `${command}-from-core`;
        },
    };
    const queue = new CoreCommandQueue_1.default({ sessionId: 'session', tabId: 1, frameId: 1 }, connection, { nextCommandId: 1, lastCommandId: 0, emitter: { emit: () => null } }, new CallsiteLocator_1.default());
    let releaseIntercept = () => null;
    const interceptBlocked = new Promise(resolve => {
        releaseIntercept = resolve;
    });
    const intercepted = queue.intercept((_meta, command) => `${command}-intercepted`, async () => {
        const inside = await queue.run('Inside.command');
        await interceptBlocked;
        return inside;
    });
    await new Promise(setImmediate);
    // the script's own command, sent while the intercept is still running
    await expect(queue.run('Outside.command')).resolves.toBe('Outside.command-from-core');
    releaseIntercept();
    await expect(intercepted).resolves.toBe('Inside.command-intercepted');
    expect(sent).toEqual(['Outside.command']);
});
//# sourceMappingURL=CoreCommandQueue.test.js.map