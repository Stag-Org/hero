import { Helpers } from '@stag-org/hero-testing';
import CoreSessions from '../lib/CoreSessions';
import CallsiteLocator from '../lib/CallsiteLocator';
import MockConnectionToCore from './_MockConnectionToCore';

afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

it('closes a session Core creates after the caller stopped waiting for it', async () => {
  const connection = new MockConnectionToCore(async payload => {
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
  Helpers.onClose(() => connection.disconnect());
  const sessions = new CoreSessions(connection, 1, 50);

  await expect(sessions.create({}, new CallsiteLocator())).rejects.toThrow();

  // once Core answers, the session nobody waits for is closed, and its slot is free again
  await new Promise(resolve => setTimeout(resolve, 600));
  const commands = connection.outgoingSpy.mock.calls.map(c => c[0].command);
  expect(commands).toContain('Session.close');
  expect(sessions.size).toBe(0);
  expect(sessions.hasAvailability()).toBe(true);
});

it.each([1, 2])('applies negotiated capacity %i to concurrent startup requests', async limit => {
  let created = 0;
  const connection = new MockConnectionToCore(({ command, messageId }) => ({
    responseId: messageId,
    data:
      command === 'Core.connect'
        ? { maxConcurrency: limit }
        : command === 'Core.createSession'
          ? { tabId: 1, sessionId: String(++created) }
          : {},
  }));
  Helpers.onClose(() => connection.disconnect());
  const pending = Array.from({ length: 3 }, () =>
    connection.createSession({}, new CallsiteLocator()),
  );
  const initial = await Promise.all(pending.slice(0, limit));
  await new Promise(resolve => setImmediate(resolve));
  const beforeRelease = created;
  for (const session of initial) await session?.close();
  for (const request of pending.slice(limit)) await (await request)?.close();
  expect(beforeRelease).toBe(limit);
  expect(created).toBe(3);
});
