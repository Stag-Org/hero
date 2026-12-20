import { Helpers } from '@stag-org/hero-testing/index';
import * as Fs from 'fs';
import Core, { Session } from '../index';
import type ConnectionToHeroClient from '../connections/ConnectionToHeroClient';

afterEach(Helpers.afterEach);
afterAll(Helpers.afterAll);

describe('basic Core tests', () => {
  it('starts, configures, and shuts down', async () => {
    const core = new Core();
    Helpers.onClose(core.close);
    const connection = core.addConnection();
    Helpers.onClose(() => connection.disconnect());
    await connection.connect({ maxConcurrentClientCount: 5 });

    expect(core.pool.maxConcurrentAgents).toBe(5);
    expect(core.pool.activeAgentsCount).toBe(0);

    await Core.shutdown();
  });

  it('runs createTab', async () => {
    const core = new Core();
    Helpers.onClose(core.close);
    const connection = core.addConnection();
    Helpers.onClose(() => connection.disconnect());
    await connection.connect({ maxConcurrentClientCount: 2 });
    await connection.createSession();

    expect(core.pool.maxConcurrentAgents).toBe(2);
    expect(core.pool.activeAgentsCount).toBe(1);

    const didClose = new Promise(resolve => Session.events.on('closed', resolve));
    await core.close();
    expect(core.pool.activeAgentsCount).toBe(0);
    await expect(didClose).resolves.toBeTruthy();
  });

  it('can delete session databases', async () => {
    const core = new Core();
    Helpers.onClose(core.close);
    const connection = core.addConnection();
    Helpers.onClose(() => connection.disconnect());
    await connection.connect({ maxConcurrentClientCount: 2 });
    const { session } = await Session.create({ sessionPersistence: false }, core);

    expect(Fs.existsSync(session.db.path)).toBe(true);
    await session.close();
    expect(Fs.existsSync(session.db.path)).toBe(false);
  });

  it('can subscribe to Sessions created and closed', async () => {
    const core = new Core();
    Helpers.onClose(core.close);
    const newSession = jest.fn();
    const closedSession = jest.fn();
    Session.events.on('new', newSession);
    Session.events.on('closed', closedSession);
    const { session } = await Session.create({}, core);
    Helpers.needsClosing.push(session!);
    expect(newSession).toHaveBeenCalledTimes(1);
    expect(newSession.mock.calls[0]).toBeTruthy();
    await session.close();
    await new Promise(setImmediate);
    expect(closedSession).toHaveBeenCalledTimes(1);
    expect(closedSession.mock.calls[0][0].id).toBe(session.id);
    expect(closedSession.mock.calls[0][0].databasePath).toBeTruthy();
  });
});

describe('failed session starts', () => {
  async function startPoolOfOne(): Promise<{ core: Core; connection: ConnectionToHeroClient }> {
    const core = new Core();
    Helpers.onClose(core.close);
    const connection = core.addConnection();
    Helpers.onClose(() => connection.disconnect());
    await connection.connect({ maxConcurrentClientCount: 1 });
    return { core, connection };
  }

  async function expectSlotFree(core: Core): Promise<void> {
    expect(core.pool.activeAgentsCount).toBe(0);
    // a second client gets the only slot with no manual cleanup
    const next = core.addConnection();
    Helpers.onClose(() => next.disconnect());
    const created = await Promise.race([
      next.createSession(),
      new Promise<null>(resolve => setTimeout(() => resolve(null), 20e3).unref()),
    ]);
    expect(created?.sessionId).toBeTruthy();
    await next.disconnect();
  }

  it('closes a session whose client disconnected during createSession (#185)', async () => {
    const { core, connection } = await startPoolOfOne();
    const sessionId = 'disconnected-client-session';
    const created = connection.createSession({ sessionId });
    await connection.disconnect();
    await expect(created).rejects.toThrow('Connection closed');

    expect(Session.get(sessionId)).toBeUndefined();
    await expectSlotFree(core);
  });

  it('rolls back a session whose first tab fails to open (#187)', async () => {
    const { core, connection } = await startPoolOfOne();
    const createTab = jest
      .spyOn(Session.prototype, 'createTab')
      .mockRejectedValueOnce(new Error('tab failed'));
    const sessionId = 'failed-tab-session';
    await expect(connection.createSession({ sessionId })).rejects.toThrow('tab failed');
    createTab.mockRestore();

    expect(Session.get(sessionId)).toBeUndefined();
    await expectSlotFree(core);
    // the same id can be used again
    const retry = await connection.createSession({ sessionId });
    expect(retry.sessionId).toBe(sessionId);
  });

  it('rolls back a session whose browser fails to open (#187)', async () => {
    const { core, connection } = await startPoolOfOne();
    const openBrowser = jest
      .spyOn(Session.prototype, 'openBrowser')
      .mockRejectedValueOnce(new Error('browser failed'));
    const sessionId = 'failed-browser-session';
    await expect(connection.createSession({ sessionId })).rejects.toThrow('browser failed');
    openBrowser.mockRestore();

    expect(Session.get(sessionId)).toBeUndefined();
    await expectSlotFree(core);
  });

  it('rolls back a session that fails while it is built (#187)', async () => {
    const { core, connection } = await startPoolOfOne();
    const sessionId = 'failed-build-session';
    await expect(
      connection.createSession({ sessionId, userAgent: '~ chrome = 1' }),
    ).rejects.toThrow();

    expect(Session.get(sessionId)).toBeUndefined();
    await expectSlotFree(core);
  });
});
