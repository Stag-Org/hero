import Hero, { ConnectionToHeroCore } from '@stag-org/hero';
import HeroCore, { CoreServer } from '@stag-org/hero-core';
import { Helpers } from '@stag-org/hero-testing';
import { ITestKoaServer } from '@stag-org/hero-testing/helpers';
import DefaultBrowserEmulator from '@stag-org/default-browser-emulator';
import * as Fs from 'fs';
import * as Os from 'os';
import * as Path from 'path';
import WsTransportToCore from '@stag-org/net/lib/WsTransportToCore';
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

  it('returns page data that has a __type key to a client unchanged', async () => {
    const data = { name: 'Widget', offers: { __type: 'Map', value: 5 } };
    koaServer.get('/core-server-data', ctx => {
      ctx.body = `<html><body><script id="data" type="application/json">${JSON.stringify(data)}</script></body></html>`;
    });
    const hero = new Hero({ connectionToCore: { host: address, authToken } });
    Helpers.needsClosing.push(hero);
    await hero.goto(`${koaServer.baseUrl}/core-server-data`);
    await expect(
      hero.getJsValue('JSON.parse(document.getElementById("data").textContent)'),
    ).resolves.toEqual(data);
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

  it.each([
    ['text that is not JSON', 'not json', 'closed'],
    [
      'an error with an unknown name',
      JSON.stringify({ __type: 'Error', value: { name: 'Function', message: 'x' } }),
      'answered',
    ],
    [
      'an array with an unknown type',
      JSON.stringify({ __type: 'ArrayBuffer64', value: 'AAAA', arrayType: 'Function' }),
      'answered',
    ],
  ])('keeps serving after a client sends %s', async (_, message, expected) => {
    const ws = new WebSocket(`ws://${address}/hero`, {
      headers: { authorization: `Bearer ${authToken}` },
    });
    await new Promise(resolve => ws.once('open', resolve));
    const outcome = new Promise<string>(resolve => {
      ws.on('message', data => {
        if (JSON.parse(String(data)).responseId === 'next') resolve('answered');
      });
      ws.once('close', () => resolve('closed'));
    });
    ws.send(message);
    ws.send(JSON.stringify({ command: 'Core.connect', args: [{}], messageId: 'next' }));
    await expect(outcome).resolves.toBe(expected);
    ws.close();

    await expect(openRawSocket({ authorization: `Bearer ${authToken}` })).resolves.toEqual({
      status: 'open',
    });
  });

  it("reuses the sessionId of another client's stored session only with its token", async () => {
    const connectionToCore = { host: address, authToken };
    const sessionId = `core-server-${process.pid}-${Date.now()}`;
    const hero1 = new Hero({ connectionToCore, sessionId, mode: 'browserless' });
    Helpers.needsClosing.push(hero1);
    await expect(hero1.sessionId).resolves.toBe(sessionId);
    await hero1.setSnippet('secret', 'from hero1');
    const sessionToken = await hero1.sessionToken;
    await hero1.close();

    const hero2 = new Hero({ connectionToCore, sessionId, mode: 'browserless' });
    Helpers.needsClosing.push(hero2);
    await expect(hero2.sessionId).rejects.toThrow('Pass its sessionToken as sessionToken');

    const hero3 = new Hero({ connectionToCore, sessionId, sessionToken, mode: 'browserless' });
    Helpers.needsClosing.push(hero3);
    await expect(hero3.sessionId).resolves.toBe(sessionId);
    await expect(hero3.getSnippet('secret')).resolves.toBe('from hero1');

    const newSessionId = `${sessionId}-new`;
    const hero4 = new Hero({ connectionToCore, sessionId: newSessionId, mode: 'browserless' });
    Helpers.needsClosing.push(hero4);
    await expect(hero4.sessionId).resolves.toBe(newSessionId);
  });

  it("keeps Core's limit on concurrent sessions when a client asks for a lower one", async () => {
    const maxConcurrentAgents = core.pool.maxConcurrentAgents;
    try {
      // the client sends its maxConcurrency when it connects
      const connectionToCore = new ConnectionToHeroCore(
        new WsTransportToCore(address, { authToken }),
        { maxConcurrency: 1 },
      );
      Helpers.onClose(() => connectionToCore.disconnect());
      const hero = new Hero({ connectionToCore, mode: 'browserless' });
      Helpers.needsClosing.push(hero);
      await expect(hero.sessionId).resolves.toBeTruthy();
      expect(core.pool.maxConcurrentAgents).toBe(maxConcurrentAgents);
    } finally {
      core.pool.maxConcurrentAgents = maxConcurrentAgents;
    }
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

  it.each(['browserEngine', 'executablePath'])(
    'launches nothing a client names in its %s',
    async option => {
      const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'hero-client-engine-'));
      Helpers.onClose(() => Fs.rmSync(dir, { recursive: true, force: true }));
      const executablePath = Path.join(dir, 'chrome');
      const launched = Path.join(dir, 'launched');
      Fs.writeFileSync(executablePath, `#!/bin/sh\ntouch "${launched}"\n`, { mode: 0o755 });

      const { userAgentOption } = DefaultBrowserEmulator.selectBrowserMeta();
      const browserEngine = {
        name: 'chrome',
        fullVersion: '158.0.0.0',
        executablePath,
        executablePathEnvVar: '',
        launchArguments: [],
        isInstalled: true,
      };
      const hero = new Hero({
        connectionToCore: { host: address, authToken },
        // the emulator keeps a given engine when the client also names a user agent
        userProfile: { userAgent: userAgentOption },
        ...(option === 'browserEngine' ? { browserEngine } : { executablePath }),
      } as any);
      Helpers.needsClosing.push(hero);

      await expect(hero.sessionId).rejects.toThrow('HeroCore.allowClientLaunchOptions');
      expect(Fs.existsSync(launched)).toBe(false);
    },
  );
});
