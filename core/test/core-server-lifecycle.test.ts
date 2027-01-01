import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import CoreServer from '../lib/CoreServer';
import Core, { Session } from '../index';
import Hero from '@stag-org/hero';
test('a token with embedded whitespace fails at configuration time', () => {
  expect(() => new CoreServer({} as any, { authToken: randomUUID() + ' words' })).toThrow(
    /whitespace/,
  );
});
test('closing one server waits for its sessions without closing the shared Core', async () => {
  const core = new Core({ disableSessionPersistence: true });
  const authToken = randomUUID();
  const server = new CoreServer(core, { authToken });
  await core.start();
  const shared = core.addConnection();
  const host = await server.listen();
  const hero = new Hero({ mode: 'browserless', connectionToCore: { host, authToken } });
  let release!: () => void;
  const gate = new Promise<void>(r => {
    release = r;
  });
  try {
    const session = Session.get(await hero.sessionId)!;
    const entered = once(session as any, 'will-close');
    session.on('will-close', event => {
      event.waitForPromise = gate;
    });
    let done = false;
    const stopped = server.close().then(() => {
      done = true;
    });
    await entered;
    await new Promise(resolve => setImmediate(resolve));
    try {
      expect(done).toBe(false);
    } finally {
      release();
      await stopped;
    }
    expect(core.connections.has(shared)).toBe(true);
    expect(core.isClosing).toBeFalsy();
  } finally {
    release();
    await hero.close().catch(() => null);
    await core.close();
  }
});
