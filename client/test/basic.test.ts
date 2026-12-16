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

const defaultMockedPayload = payload => {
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
  jest.spyOn<any, any>(UlixeeHostsConfig.global, 'save').mockImplementation(() => null);
  UlixeeHostsConfig.global.setVersionHost('1', 'localhost:8080');

  it('connects to a Core registered for a compatible version', async () => {
    const version = pkg.version;
    const next = VersionUtils.nextVersion(version);
    await UlixeeHostsConfig.global.setVersionHost(next, 'localhost:8081');

    const connectionToCore = ConnectionFactory.createConnection({});
    expect(connectionToCore.transport.host).toContain('ws://localhost:8081');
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
