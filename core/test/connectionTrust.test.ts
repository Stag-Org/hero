import { Helpers } from '@stag-org/hero-testing/index';
import WebSocket = require('ws');
import Core, { CoreServer } from '../index';

let core: Core;
beforeAll(() => {
  core = new Core();
  Helpers.onClose(core.close, true);
});
afterEach(Helpers.afterEach);
afterAll(Helpers.afterAll);

describe('connection trust', () => {
  it('adds a connection as untrusted unless the caller says it is trusted', async () => {
    const untrusted = core.addConnection();
    const trusted = core.addConnection(undefined, { trusted: true });
    const trustedByStatic = Core.addConnection(undefined, { trusted: true });
    for (const connection of [untrusted, trusted, trustedByStatic]) {
      Helpers.onClose(() => connection.disconnect());
    }
    expect(untrusted.isTrusted).toBe(false);
    expect(core.addConnection(undefined, {}).isTrusted).toBe(false);
    expect(trusted.isTrusted).toBe(true);
    expect(trustedByStatic.isTrusted).toBe(true);
    expect(Core.instances[0].connections.has(trustedByStatic)).toBe(true);
  });

  it('never trusts a CoreServer connection, also from this machine', async () => {
    const authToken = 'test-secret-0123456789abcdef';
    const server = new CoreServer(core, { authToken });
    Helpers.onClose(() => server.close());
    const address = await server.listen();
    const before = new Set(core.connections);

    const ws = new WebSocket(`ws://${address}/hero`, {
      headers: { authorization: `Bearer ${authToken}` },
    });
    Helpers.onClose(() => ws.close());
    await new Promise<void>((resolve, reject) => {
      ws.once('open', () => resolve());
      ws.once('error', reject);
    });

    const added = [...core.connections].filter(x => !before.has(x));
    expect(added).toHaveLength(1);
    expect(added[0].isTrusted).toBe(false);
  });
});

test('a busy port rejects listen without an uncaught websocket error', async () => {
  const authToken = 'test-secret-0123456789abcdef';
  const first = new CoreServer(core, { authToken });
  const port = Number((await first.listen()).split(':').pop());
  const other = new CoreServer(core, { authToken, port });
  try {
    await expect(other.listen()).rejects.toMatchObject({ code: 'EADDRINUSE' });
  } finally {
    await Promise.all([other.close(), first.close()]);
  }
});
