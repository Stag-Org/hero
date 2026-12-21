import CoreCommandQueue from '../lib/CoreCommandQueue';
import CallsiteLocator from '../lib/CallsiteLocator';

test('commands sent from outside an intercept still reach Core (#210)', async () => {
  const sent: string[] = [];
  const connection = {
    disconnectAction: null,
    sendRequest: async ({ command }: { command: string }) => {
      sent.push(command);
      return `${command}-from-core`;
    },
  } as any;
  const queue = new CoreCommandQueue(
    { sessionId: 'session', tabId: 1, frameId: 1 },
    connection,
    { nextCommandId: 1, lastCommandId: 0, emitter: { emit: () => null } } as any,
    new CallsiteLocator(),
  );

  let releaseIntercept: () => void = () => null;
  const interceptBlocked = new Promise<void>(resolve => {
    releaseIntercept = resolve;
  });
  const intercepted = queue.intercept(
    (_meta, command) => `${command}-intercepted`,
    async () => {
      const inside = await queue.run<string>('Inside.command');
      await interceptBlocked;
      return inside;
    },
  );
  await new Promise(setImmediate);

  // the script's own command, sent while the intercept is still running
  await expect(queue.run('Outside.command')).resolves.toBe('Outside.command-from-core');
  releaseIntercept();
  await expect(intercepted).resolves.toBe('Inside.command-intercepted');
  expect(sent).toEqual(['Outside.command']);
});
