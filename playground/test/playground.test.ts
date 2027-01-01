import TransportBridge from '@stag-org/net/lib/TransportBridge';
import Hero, { Core, HeroReplay, ConnectionToHeroCore } from '../index';

afterAll(() => Core.shutdown());

test('connects to the Core it starts in this process as a trusted connection', async () => {
  const hero = new Hero({ mode: 'browserless' });
  try {
    await expect(hero.sessionId).resolves.toBeTruthy();
    expect(Core.instances).toHaveLength(1);
    const connections = [...Core.instances[0].connections];
    expect(connections).toHaveLength(1);
    expect(connections[0].isTrusted).toBe(true);
    await expect(hero.tabs).resolves.toEqual([]);
    await expect(hero.newTab()).rejects.toThrow(/browserless/);
    expect(() => hero.activeTab).toThrow(/browserless/);
  } finally {
    await hero.close();
  }
});

test('only the last browserless client shuts down the playground', async () => {
  const first = new Hero({ mode: 'browserless' });
  const second = new Hero({ mode: 'browserless' });
  try {
    await Promise.all([first.sessionId, second.sessionId]);
    await Promise.all([first.close(), first.close()]);
    expect(Core.instances[0].connections.size).toBe(1);
    expect(Core.instances).toHaveLength(1);
  } finally {
    await second.close();
  }
  expect(Core.instances).toHaveLength(0);
});

test('replays a saved snippet using the playground Core without an external server', async () => {
  const original = new Hero({ mode: 'browserless' });
  let replay: HeroReplay | undefined;
  try {
    await original.setSnippet('status', 'saved');
    const replaySessionId = await original.sessionId;
    const replaySessionToken = await original.sessionToken;
    replay = new HeroReplay({ replaySessionId, replaySessionToken, mode: 'browserless' });
    await original.close();
    expect(Core.instances).toHaveLength(1);
    await expect(replay.getSnippet('status')).resolves.toBe('saved');
  } finally {
    await original.close();
    await replay?.close();
  }
  expect(Core.instances).toHaveLength(0);
});

test('uses the supplied Hero when replay wraps an existing instance', async () => {
  const hero = new Hero({ mode: 'browserless' });
  const replay = new HeroReplay({ hero });
  try {
    expect(await replay.sessionId).toBe(await hero.sessionId);
    expect(Core.instances[0].connections.size).toBe(1);
  } finally {
    await replay.close();
  }
  expect(Core.instances).toHaveLength(0);
});

test('preserves an explicit connection instead of starting a playground Core', async () => {
  const external = new Core();
  const bridge = new TransportBridge();
  const connectionToCore = new ConnectionToHeroCore(bridge.transportToCore);
  external.addConnection(bridge.transportToClient, { trusted: true });
  const replay = new HeroReplay({ connectionToCore, mode: 'browserless' });
  try {
    expect(await replay.sessionId).toBeTruthy();
    expect(connectionToCore.hasActiveSessions()).toBe(true);
    expect(Core.instances).toHaveLength(1);
  } finally {
    await replay.close();
    await connectionToCore.disconnect();
    await external.close();
  }
});
