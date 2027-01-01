import DomStateHandler from '../lib/DomStateHandler';
import DisconnectedError from '@stag-org/net/errors/DisconnectedError';
import ConnectionToHeroCore from '../connections/ConnectionToHeroCore';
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

test('a later failure cannot replace the original retry', async () => {
  const seen: string[] = [];
  const queue = new CoreCommandQueue(
    null,
    {
      sendRequest: async ({ command, retryNumber }: any) => {
        seen.push(command);
        if (!retryNumber) throw new Error('failed');
        return command;
      },
    } as any,
    null,
    new CallsiteLocator(),
  );
  let attempts = 0;
  queue.registerCommandRetryHandlerFn(async () => {
    attempts += 1;
    if (attempts === 1) {
      await queue.run('other').catch(() => null);
    }
    return true;
  });
  await expect(queue.run('original')).resolves.toBe('original');
  expect(seen).toEqual(['original', 'other', 'original']);
});

test('DOM waits reject asynchronous definitions and predicates and surface disconnects', async () => {
  const disconnected = new DisconnectedError();
  const tab = {
    commandQueue: { intercept: (_fn: any, run: any) => run() },
    addEventListener: async () => {
      throw disconnected;
    },
  } as any;
  const bad = new DomStateHandler(
    {
      all: async () => {
        throw new Error('late');
      },
    },
    undefined,
    tab,
    [],
  );
  await expect(bad.waitFor()).rejects.toThrow('synchronous');
  const handler = new DomStateHandler({ all: () => {} }, undefined, tab, []);
  await expect(
    (handler as any).isAssertionValid(Promise.resolve(1), async () => true),
  ).rejects.toThrow('promises');
  await expect(handler.waitFor()).rejects.toBe(disconnected);
  await expect(handler.check()).resolves.toBe(false);
});

test('reconnecting renews command and session queues', async () => {
  const connection = new ConnectionToHeroCore({ on: () => {}, off: () => {} } as any);
  vi.spyOn(connection, 'sendRequest').mockResolvedValue({} as any);
  await (connection as any).afterDisconnectHook();
  await (connection as any).afterConnect({ startTime: Date.now() });
  await expect(connection.commandQueue.run('again')).resolves.toEqual({});
  await expect((connection as any).coreSessions.queue.run(async () => 42)).resolves.toBe(42);
});

test('an undelivered request rejects on disconnect', async () => {
  const q = Object.assign(Object.create(CoreCommandQueue.prototype), {
    connection: { disconnectAction: {}, transport: { host: 'local' } },
  });
  await expect(q.sendRequest({})).rejects.toBeInstanceOf(DisconnectedError);
});
