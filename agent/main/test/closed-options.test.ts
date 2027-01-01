import Agent from '../lib/Agent';
import Plugins from '../lib/Plugins';

test('post-close readers can inspect optional values without retaining the live profile', () => {
  const original = {
    browserEngine: {} as any,
    viewport: { width: 1200 } as any,
    options: { disableIncognito: true },
  };
  const plugins = new Plugins(original);
  const agent = Object.assign(Object.create(Agent.prototype), { plugins });
  expect(agent.emulationProfile.viewport.width).toBe(1200);
  expect(agent.isIncognito).toBe(false);
  plugins.onClose();
  expect(agent.emulationProfile).not.toBe(original);
  expect(agent.emulationProfile.viewport).toBeUndefined();
  expect(agent.emulationProfile.browserEngine).toBeUndefined();
  expect(agent.isIncognito).toBe(true);
});
test('a pending open observes closure before acquiring the browser', async () => {
  let release!: () => void;
  const gate = new Promise<void>(r => {
    release = r;
  });
  const engine = {} as any;
  const plugins = new Plugins({ browserEngine: engine });
  const pool = { waitForAvailability: async () => {}, getBrowser: vi.fn() };
  const agent = Object.assign(Object.create(Agent.prototype), {
    plugins,
    pool,
    options: { browserEngine: engine },
    logger: { info: vi.fn(), warn: vi.fn(), stats: vi.fn(), error: vi.fn() },
  });
  const start = vi.fn(() => gate);
  plugins.hook({ onNewPage: vi.fn(), configure: start } as any);
  const opening = agent.open();
  await new Promise(setImmediate);
  agent.isClosing = Promise.resolve();
  plugins.onClose();
  release();
  await expect(opening).rejects.toThrow('Agent closed');
  expect(pool.getBrowser).not.toHaveBeenCalled();
  expect(agent.emulationProfile.options).toBeUndefined();
});
