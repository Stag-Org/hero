import Hero from '@stag-org/hero';
import HeroCore, { CoreServer } from '@stag-org/hero-core';
import { Helpers } from '@stag-org/hero-testing';
import { ITestKoaServer } from '@stag-org/hero-testing/helpers';
import WebSocket = require('ws');

const authToken = 'test-secret-0123456789abcdef';
let koaServer: ITestKoaServer;
let core: HeroCore;
let server: CoreServer;
let address: string;

beforeAll(async () => {
  core = new HeroCore();
  Helpers.onClose(core.close, true);
  server = new CoreServer(core, { authToken, maxPayloadBytes: 64 * 1024 });
  Helpers.onClose(() => server.close(), true);
  address = await server.listen();
  koaServer = await Helpers.runKoaServer();
});
afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

function openRawSocket(
  headers: Record<string, string>,
): Promise<{ status: string; code?: number }> {
  return new Promise(resolve => {
    const ws = new WebSocket(`ws://${address}/hero`, { headers });
    ws.once('open', () => {
      resolve({ status: 'open' });
      ws.close();
    });
    ws.once('unexpected-response', (req, res) => {
      resolve({ status: 'refused', code: res.statusCode });
      req.destroy();
    });
    ws.once('error', () => resolve({ status: 'error' }));
  });
}

describe('CoreServer', () => {
  it('requires an authToken of at least 16 characters', () => {
    expect(() => new CoreServer(core, { authToken: undefined as unknown as string })).toThrow(
      'needs an authToken',
    );
    expect(() => new CoreServer(core, { authToken: 'short' })).toThrow('needs an authToken');
  });

  it('listens on localhost by default', () => {
    expect(address).toMatch(/^127\.0\.0\.1:\d+$/);
  });

  it('runs a Hero session for a client with the authToken', async () => {
    koaServer.get('/core-server', ctx => {
      ctx.body = '<html><body><h1>Served</h1></body></html>';
    });
    const hero = new Hero({ connectionToCore: { host: address, authToken } });
    Helpers.needsClosing.push(hero);
    await hero.goto(`${koaServer.baseUrl}/core-server`);
    await hero.waitForPaintingStable();
    await expect(hero.document.querySelector('h1').textContent).resolves.toBe('Served');
  });

  it('refuses a connection without the authToken', async () => {
    await expect(openRawSocket({})).resolves.toEqual({ status: 'refused', code: 401 });
    await expect(
      openRawSocket({ authorization: 'Bearer wrong-secret-0123456789' }),
    ).resolves.toEqual({
      status: 'refused',
      code: 401,
    });

    const hero = new Hero({ connectionToCore: { host: address } });
    Helpers.needsClosing.push(hero);
    await expect(hero.sessionId).rejects.toThrow();
  });

  it('refuses a connection from a web page origin', async () => {
    await expect(
      openRawSocket({ authorization: `Bearer ${authToken}`, origin: 'https://evil.example' }),
    ).resolves.toEqual({ status: 'refused', code: 403 });
    await expect(openRawSocket({ authorization: `Bearer ${authToken}` })).resolves.toEqual({
      status: 'open',
    });
  });

  it('closes a connection that sends a message larger than maxPayloadBytes', async () => {
    const closeCode = await new Promise<number>(resolve => {
      const ws = new WebSocket(`ws://${address}/hero`, {
        headers: { authorization: `Bearer ${authToken}` },
      });
      ws.once('open', () => ws.send('x'.repeat(128 * 1024)));
      ws.once('close', code => resolve(code));
    });
    expect(closeCode).toBe(1009);
  });
});
