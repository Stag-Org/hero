import { InternalPropertiesSymbol } from '../lib/internal';
import { Helpers } from '@stag-org/hero-testing';
import UlixeeHostsConfig from '@stag-org/commons/config/hosts';
import * as VersionUtils from '@stag-org/commons/lib/VersionUtils';
import Callsite from '@stag-org/commons/lib/Callsite';
import Hero from '../index';
import ConnectionFactory from '../connections/ConnectionFactory';
import MockConnectionToCore from './_MockConnectionToCore';
import CallsiteLocator from '../lib/CallsiteLocator';

const pkg = require('../package.json');

afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

const defaultMockedPayload = (payload: { command: string; messageId?: string }): any => {
  if (payload.command === 'Core.createSession') {
    return {
      responseId: payload.messageId,
      data: { tabId: 'tab-id', sessionId: 'session-id' },
    };
  }
  return {
    responseId: payload.messageId,
    data: {},
  };
};

describe('basic Hero tests', () => {
  it('creates and closes a hero', async () => {
    const connectionToCore = new MockConnectionToCore(defaultMockedPayload);
    const hero = new Hero({ connectionToCore });
    await hero.connect();
    await hero.close();

    const outgoingCommands = connectionToCore.outgoingSpy.mock.calls;
    expect(outgoingCommands.map(c => c[0].command)).toMatchObject([
      'Core.connect',
      'Core.createSession',
      'Session.close',
    ]);
  });

  it('emits commandId events', async () => {
    const connectionToCore = new MockConnectionToCore(defaultMockedPayload);
    const hero = new Hero({ connectionToCore });
    await hero.connect();
    const events: { command: string; commandId: number; args: any[] }[] = [];

    void hero.on('command', (command, commandId, args) => {
      events.push({ command, commandId, args });
    });

    await hero.close();

    const outgoingCommands = connectionToCore.outgoingSpy.mock.calls;
    expect(outgoingCommands.map(c => c[0].command)).toMatchObject([
      'Core.connect',
      'Core.createSession',
      'Session.close',
    ]);

    expect(events).toMatchObject([
      {
        command: 'Session.close',
        commandId: 1,
        args: [false],
      },
    ]);
  });

  it('includes callsites for commands', async () => {
    const connectionToCore = new MockConnectionToCore(defaultMockedPayload);
    const hero = new Hero({ connectionToCore });
    await hero.connect();
    await hero.close();

    const outgoingCommands = connectionToCore.outgoingSpy.mock.calls;

    // Core.connect doesn't run over a command queue, so never gets callsites
    expect(outgoingCommands.filter(c => c[0].callsite)).toHaveLength(2);
  });
});

describe('Connection tests', () => {
  vi.spyOn<any, any>(UlixeeHostsConfig.global, 'save').mockImplementation(() => null);
  UlixeeHostsConfig.global.setVersionHost('1', 'localhost:8080');

  it('connects to a Core registered for a compatible version', async () => {
    const version = pkg.version;
    const next = VersionUtils.nextVersion(version);
    await UlixeeHostsConfig.global.setVersionHost(next, 'localhost:8081');

    const connectionToCore = ConnectionFactory.createConnection({});
    expect(connectionToCore.transport.host).toContain('ws://localhost:8081');
  });

  describe('HERO_CORE_HOST and HERO_CORE_AUTH_TOKEN', () => {
    afterEach(() => {
      delete process.env.HERO_CORE_HOST;
      delete process.env.HERO_CORE_AUTH_TOKEN;
    });

    it('connects to the Core they name before the hosts file', async () => {
      process.env.HERO_CORE_HOST = 'core.example.test:1818';
      process.env.HERO_CORE_AUTH_TOKEN = 'token-from-the-environment-0123456789';
      const connectionToCore = ConnectionFactory.createConnection({});
      const transport = connectionToCore.transport as any;
      await transport.hostPromise;
      expect(transport.host).toContain('ws://core.example.test:1818');
      expect(transport.options.authToken).toBe('token-from-the-environment-0123456789');
    });

    it('give way to options given in code', async () => {
      process.env.HERO_CORE_HOST = 'core.example.test:1818';
      process.env.HERO_CORE_AUTH_TOKEN = 'token-from-the-environment-0123456789';
      const fromOptions = ConnectionFactory.createConnection({
        host: 'localhost:1337',
        authToken: 'token-from-the-code-0123456789',
      });
      const transport = fromOptions.transport as any;
      await transport.hostPromise;
      expect(transport.host).toContain('ws://localhost:1337');
      expect(transport.options.authToken).toBe('token-from-the-code-0123456789');

      const tokenOnly = ConnectionFactory.createConnection({
        authToken: 'token-from-the-code-0123456789',
      }).transport as any;
      await tokenOnly.hostPromise;
      expect(tokenOnly.host).toContain('ws://core.example.test:1818');
      expect(tokenOnly.options.authToken).toBe('token-from-the-code-0123456789');
    });
  });

  it('sends the token a Core registered for this machine (hero-core start)', async () => {
    const version = pkg.version;
    const next = VersionUtils.nextVersion(version);
    await UlixeeHostsConfig.global.setVersionHost(
      next,
      'localhost:8082',
      'token-from-hosts-0123456789',
    );

    const transport = ConnectionFactory.createConnection({}).transport as any;
    await transport.hostPromise;
    expect(transport.host).toContain('ws://localhost:8082');
    expect(transport.options.authToken).toBe('token-from-hosts-0123456789');
  });

  it('should tell a user how to start a Core if none is compatible', async () => {
    const version = pkg.version;
    const next = VersionUtils.nextVersion(version);
    await UlixeeHostsConfig.global.setVersionHost(next, null);
    expect(() => ConnectionFactory.createConnection({})).toThrow(
      'compatible Hero Core was not found',
    );
    expect(() => ConnectionFactory.createConnection({})).toThrow('Start a CoreServer');
  });
});

describe('CallsiteLocator tests', () => {
  it('should be able to properly get a script location', () => {
    const scriptInstance = new CallsiteLocator(Callsite.getEntrypoint());
    expect(scriptInstance.getCurrent()).toHaveLength(1);

    (function testNested() {
      expect(scriptInstance.getCurrent()).toHaveLength(2);
    })();
  });
});

it('keeps failed tab creation out of live tabs and closes sessions on initialization failure', async () => {
  const connectionToCore = new MockConnectionToCore(defaultMockedPayload);
  const hero = new Hero({ connectionToCore });
  await hero.connect();
  const original = hero.activeTab;
  const session = await hero[InternalPropertiesSymbol].coreSessionPromise;
  vi.spyOn(session, 'newTab').mockRejectedValueOnce(new Error('creation failed'));
  await expect(hero.newTab()).rejects.toThrow('creation failed');
  await hero.closeTab({} as any);
  vi.spyOn(session, 'getTabs').mockResolvedValue([session.firstTab]);
  expect(await hero.tabs).toEqual([original]);
  await hero.close();
  const failed = new Hero({ connectionToCore });
  await failed.on('connected', () => {
    throw new Error('plugin failed');
  });
  await expect(failed.connect()).rejects.toThrow('plugin failed');
  expect(
    connectionToCore.outgoingSpy.mock.calls.filter(c => c[0].command === 'Session.close'),
  ).toHaveLength(2);
  await connectionToCore.disconnect();
});

it('does not create an unclosable session after close', async () => {
  const connectionToCore = new MockConnectionToCore(defaultMockedPayload);
  const hero = new Hero({ connectionToCore });
  await hero.close();
  await expect(hero.connect()).rejects.toThrow(/closed/);
  await connectionToCore.disconnect();
});
it('uses the default resource intercepts unless overridden', async () => {
  const connectionToCore = new MockConnectionToCore(defaultMockedPayload);
  const before = Hero.defaults.interceptedResources;
  const create = vi.spyOn(connectionToCore, 'createSession');
  try {
    Hero.defaults.interceptedResources = [{ url: 'https://example.test' } as any];
    const hero = new Hero({ connectionToCore });
    await hero.connect();
    expect(create.mock.calls[0][0].interceptedResources).toEqual(
      Hero.defaults.interceptedResources,
    );
    await hero.close();
  } finally {
    Hero.defaults.interceptedResources = before;
    await connectionToCore.disconnect();
  }
});
it('disconnects an owned connection after failed shutdown', async () => {
  const connection = new MockConnectionToCore(defaultMockedPayload);
  const factory = vi.spyOn(ConnectionFactory, 'createConnection').mockReturnValueOnce(connection);
  const disconnect = vi.spyOn(connection, 'disconnect');
  try {
    const hero = new Hero();
    await hero.connect();
    const session = await hero[InternalPropertiesSymbol].coreSessionPromise;
    vi.spyOn(session, 'close').mockRejectedValueOnce(new Error('close failed'));
    await expect(hero.close()).rejects.toThrow('close failed');
    expect(disconnect).toHaveBeenCalled();
  } finally {
    factory.mockRestore();
    await connection.disconnect();
  }
});
it('reuses an existing wrapper for the same popup', async () => {
  const connectionToCore = new MockConnectionToCore(defaultMockedPayload);
  const hero = new Hero({ connectionToCore });
  await hero.connect();
  const session = await hero[InternalPropertiesSymbol].coreSessionPromise;
  vi.spyOn(session.firstTab, 'waitForNewTab').mockResolvedValue(session.firstTab);
  expect(await hero.waitForNewTab()).toBe(hero.activeTab);
  await hero.close();
  await connectionToCore.disconnect();
});
