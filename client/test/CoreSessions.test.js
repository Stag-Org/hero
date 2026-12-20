"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const hero_testing_1 = require("@stag-org/hero-testing");
const CoreSessions_1 = require("../lib/CoreSessions");
const CallsiteLocator_1 = require("../lib/CallsiteLocator");
const _MockConnectionToCore_1 = require("./_MockConnectionToCore");
afterAll(hero_testing_1.Helpers.afterAll);
afterEach(hero_testing_1.Helpers.afterEach);
it('closes a session Core creates after the caller stopped waiting for it', async () => {
    const connection = new _MockConnectionToCore_1.default(async (payload) => {
        if (payload.command === 'Core.createSession') {
            // Core takes longer than the caller waits
            await new Promise(resolve => setTimeout(resolve, 300));
            return {
                responseId: payload.messageId,
                data: { tabId: 'tab-id', sessionId: 'late-session', sessionToken: 'token' },
            };
        }
        return { responseId: payload.messageId, data: {} };
    });
    hero_testing_1.Helpers.onClose(() => connection.disconnect());
    const sessions = new CoreSessions_1.default(connection, 1, 50);
    await expect(sessions.create({}, new CallsiteLocator_1.default())).rejects.toThrow();
    // once Core answers, the session nobody waits for is closed, and its slot is free again
    await new Promise(resolve => setTimeout(resolve, 600));
    const commands = connection.outgoingSpy.mock.calls.map(c => c[0].command);
    expect(commands).toContain('Session.close');
    expect(sessions.size).toBe(0);
    expect(sessions.hasAvailability()).toBe(true);
});
//# sourceMappingURL=CoreSessions.test.js.map