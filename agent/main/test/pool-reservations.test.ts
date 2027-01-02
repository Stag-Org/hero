import { BrowserUtils } from '@stag-org/unblocked-agent-testing/index';
import Pool from '../lib/Pool';
import Browser from '../lib/Browser';

function fixture() {
  const pool = new Pool({ maxConcurrentAgents: 3, maxConcurrentAgentsPerBrowser: 2 });
  const launch = vi.spyOn(Browser.prototype, 'launch').mockImplementation(async function (
    this: Browser,
  ) {
    this.isLaunchStarted = true;
    this.launchPromise.resolve();
    return this;
  });
  const acquire = (id: string, dedicated = false) =>
    pool.getBrowser(
      BrowserUtils.defaultBrowserEngine,
      id,
      {},
      { disableMitm: true, disableIncognito: dedicated },
    );
  return { pool, launch, acquire };
}
afterEach(() => {
  vi.restoreAllMocks();
});

test('the pool drops subscribers to a closed browser while remaining open', async () => {
  const { pool, acquire } = fixture();
  try {
    for (let i = 0; i < 3; i += 1) {
      const b = await acquire('manual-' + i);
      await b.close();
      const registrations = [...(pool as any).events.registeredEventListeners].filter(
        x => x.emitter === b,
      );
      expect(registrations).toHaveLength(0);
    }
  } finally {
    await pool.close();
  }
});

test('a dedicated browser is retired on release but a reusable browser stays', async () => {
  const { pool, acquire } = fixture();
  try {
    for (const dedicated of [false, true]) {
      const agent = pool.createAgent();
      await pool.waitForAvailability(agent);
      const b = await acquire(agent.id, dedicated);
      await agent.close();
      await new Promise<void>(resolve => setImmediate(resolve));
      expect(pool.browsersById.has(b.id)).toBe(!dedicated);
    }
  } finally {
    await pool.close();
  }
});

test.each(['queued', 'launching'])('closing a %s owner cannot leave a reservation', async state => {
  const { pool, launch, acquire } = fixture();
  const agent = pool.createAgent();
  await pool.waitForAvailability(agent);
  let started!: () => void;
  const busy = new Promise<void>(resolve => {
    started = resolve;
  });
  let finish!: () => void;
  const gate = new Promise<void>(resolve => {
    finish = resolve;
  });
  const normal = launch.getMockImplementation()!;
  launch.mockImplementationOnce(async function (this: Browser) {
    started();
    await gate;
    return normal.call(this);
  });
  const first = acquire(state === 'queued' ? 'other' : agent.id);
  await busy;
  const pending = state === 'queued' ? acquire(agent.id) : first;
  const outcome = Promise.allSettled([pending]);
  try {
    await agent.close();
    finish();
    const [result] = await outcome;
    expect(result.status).toBe('rejected');
    expect(launch).toHaveBeenCalledTimes(1);
    expect((pool as any).browserIdByAgentId[agent.id]).toBeUndefined();
    expect(pool.browsersById.size).toBe(state === 'queued' ? 1 : 0);
  } finally {
    finish();
    await first.catch(() => null);
    await pool.close();
  }
});

test('a failed shared proxy start leaves the pool retryable', async () => {
  const pool = new Pool({});
  const proxy = { close: vi.fn() };
  (pool as any).certificateGenerator = { close: vi.fn() };
  const create = vi
    .spyOn(pool, 'createMitmProxy')
    .mockRejectedValueOnce(new Error('temporarily unavailable'))
    .mockResolvedValueOnce(proxy as any);
  try {
    await expect(pool.start()).rejects.toThrow('temporarily unavailable');
    await pool.start();
    expect(create).toHaveBeenCalledTimes(2);
    expect(pool.sharedMitmProxy).toBe(proxy);
  } finally {
    await pool.close();
  }
});
