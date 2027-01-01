import Hero from '../index';
import MockConnectionToCore from './_MockConnectionToCore';

test('a resume without blocking options does not send an explicit reset', async () => {
  const connectionToCore = new MockConnectionToCore(payload => ({
    responseId: payload.messageId,
    data:
      payload.command === 'Core.createSession' ? { sessionId: 'existing-session', tabId: 1 } : {},
  }));
  const hero = new Hero({ connectionToCore, resumeSessionId: 'existing-session' });
  await hero.connect();
  await hero.close();
  const create = connectionToCore.outgoingSpy.mock.calls.find(
    x => x[0].command === 'Core.createSession',
  )!;
  expect(create[0].args[0].blockedResourceTypes).toBeUndefined();
});
