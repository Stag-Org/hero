import { inspect } from 'util';
import ProxyPool, { IProxyPoolEvents, ProxyPoolError, redactProxyUrl } from '../lib/ProxyPool';
import { IProxyLease } from '../interfaces/IProxyProvider';

const pools: ProxyPool[] = [];
function createPool(options: ConstructorParameters<typeof ProxyPool>[0]): ProxyPool {
  const pool = new ProxyPool(options);
  pools.push(pool);
  return pool;
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  for (const pool of pools) pool.close();
  pools.length = 0;
});

const urls = ['http://a.test:8001', 'http://b.test:8002', 'http://c.test:8003'];

async function acquireNames(pool: ProxyPool, count: number): Promise<string[]> {
  const names: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const lease = await pool.acquire();
    names.push(lease.name);
    lease.release();
  }
  return names;
}

describe('strategies', () => {
  it('goes round robin by default, skipping proxies that are resting or full', async () => {
    const pool = createPool({ proxies: urls, maxSessionsPerProxy: 1, failureThreshold: 1 });
    expect(await acquireNames(pool, 4)).toEqual([
      'http://a.test:8001',
      'http://b.test:8002',
      'http://c.test:8003',
      'http://a.test:8001',
    ]);

    const b = await pool.acquire();
    expect(b.name).toBe('http://b.test:8002');
    b.report('proxy-error');
    b.release();
    // b rests: c, then a, then c again once it is free
    const c = await pool.acquire();
    expect(c.name).toBe('http://c.test:8003');
    const a = await pool.acquire();
    expect(a.name).toBe('http://a.test:8001');
    c.release();
    expect((await pool.acquire()).name).toBe('http://c.test:8003');
  });

  it('picks at random by weight', async () => {
    const pool = createPool({
      proxies: [
        { url: urls[0], weight: 1 },
        { url: urls[1], weight: 3 },
      ],
      strategy: 'random',
    });
    const random = vi.spyOn(Math, 'random');
    random.mockReturnValueOnce(0.2); // 0.8 of 4 -> first
    random.mockReturnValueOnce(0.3); // 1.2 of 4 -> second
    random.mockReturnValueOnce(0.99); // 3.96 of 4 -> second
    expect(await acquireNames(pool, 3)).toEqual([
      'http://a.test:8001',
      'http://b.test:8002',
      'http://b.test:8002',
    ]);
  });

  it('picks the least recently used proxy', async () => {
    vi.useFakeTimers({ now: 1e6 });
    const pool = createPool({ proxies: urls, strategy: 'least-recently-used' });
    const names: string[] = [];
    for (let i = 0; i < 4; i += 1) {
      const lease = await pool.acquire();
      names.push(lease.name);
      vi.advanceTimersByTime(10);
    }
    expect(names).toEqual([urls[0], urls[1], urls[2], urls[0]]);
  });

  it('takes a strategy function', async () => {
    const pool = createPool({
      proxies: urls,
      strategy: candidates => candidates[candidates.length - 1],
    });
    expect(await acquireNames(pool, 2)).toEqual([urls[2], urls[2]]);
  });

  it('rejects a strategy result that was not a candidate', async () => {
    const pool = createPool({ proxies: urls, strategy: () => ({}) as any });
    await expect(pool.acquire()).rejects.toThrow('must return one of the candidates');
  });
});

describe('tags and sticky keys', () => {
  it('only hands out proxies with the requested tags', async () => {
    const pool = createPool({
      proxies: [
        { url: urls[0], tags: { country: 'US', kind: 'datacenter' } },
        { url: urls[1], tags: { country: 'DE', kind: 'residential' } },
        { url: urls[2], tags: { country: 'us', kind: 'residential' } },
      ],
    });
    const lease = await pool.acquire({ tags: { country: 'US', kind: 'residential' } });
    expect(lease.name).toBe(urls[2]);
    expect(lease.tags).toEqual({ country: 'us', kind: 'residential' });

    await expect(pool.acquire({ tags: { country: 'FR' } })).rejects.toMatchObject({
      code: 'ERR_PROXY_POOL_NO_MATCH',
    });
  });

  it('keeps a sticky key on its proxy while it is healthy', async () => {
    const pool = createPool({ proxies: urls, failureThreshold: 1 });
    const first = await pool.acquire({ stickyKey: 'account-1' });
    first.release();
    await acquireNames(pool, 2);
    const again = await pool.acquire({ stickyKey: 'account-1' });
    expect(again.name).toBe(first.name);

    again.report('blocked');
    again.release();
    const moved = await pool.acquire({ stickyKey: 'account-1' });
    expect(moved.name).not.toBe(first.name);
  });

  it('builds gateway urls per session, stable for a sticky key', async () => {
    const pool = createPool({
      proxies: [
        { url: 'http://customer-x-sessid-{session}:pw@gw.test:7777', tags: { country: 'DE' } },
        {
          name: 'gateway-2',
          url: ({ sessionKey, tags }) =>
            `http://u-cc-${tags.country}-s-${sessionKey}:pw@gw2.test:7777`,
          tags: { country: 'FR' },
        },
      ],
    });
    const one = await pool.acquire({ tags: { country: 'DE' } });
    const two = await pool.acquire({ tags: { country: 'DE' } });
    expect(one.url).toMatch(/^http:\/\/customer-x-sessid-[0-9a-f]{16}:pw@gw\.test:7777$/);
    expect(two.url).not.toBe(one.url);
    expect(one.name).toBe('http://customer-x-sessid-{session}@gw.test:7777');

    const sticky1 = await pool.acquire({ tags: { country: 'FR' }, stickyKey: 'acct' });
    const sticky2 = await pool.acquire({ tags: { country: 'FR' }, stickyKey: 'acct' });
    expect(sticky1.url).toMatch(/^http:\/\/u-cc-FR-s-[0-9a-f]{16}:pw@gw2\.test:7777$/);
    expect(sticky2.url).toBe(sticky1.url);
    expect(sticky1.name).toBe('gateway-2');
  });
});

describe('concurrency', () => {
  it('waits for a free slot when every proxy is at its limit', async () => {
    const pool = createPool({ proxies: [urls[0]], maxSessionsPerProxy: 2 });
    const one = await pool.acquire();
    await pool.acquire();
    let third: IProxyLease | undefined;
    const waiting = pool.acquire().then(x => (third = x));
    await new Promise(setImmediate);
    expect(third).toBeUndefined();

    one.release();
    one.release(); // a second release changes nothing
    await waiting;
    expect(third!.name).toBe(urls[0]);
    expect(pool.stats()[0].activeSessions).toBe(2);
  });

  it('honours a limit per proxy', async () => {
    const pool = createPool({
      proxies: [{ url: urls[0], maxSessions: 1 }, urls[1]],
      maxSessionsPerProxy: 5,
    });
    const names: string[] = [];
    for (let i = 0; i < 4; i += 1) names.push((await pool.acquire()).name);
    expect(names).toEqual([urls[0], urls[1], urls[1], urls[1]]);
  });

  it('throws instead of waiting when asked to', async () => {
    const pool = createPool({ proxies: [urls[0]], maxSessionsPerProxy: 1, whenExhausted: 'throw' });
    await pool.acquire();
    await expect(pool.acquire()).rejects.toMatchObject({ code: 'ERR_PROXY_POOL_EXHAUSTED' });
  });

  it('stops waiting after the acquire timeout or an abort', async () => {
    vi.useFakeTimers();
    const pool = createPool({ proxies: [urls[0]], maxSessionsPerProxy: 1, acquireTimeoutMs: 1e3 });
    await pool.acquire();
    const timedOut = pool.acquire();
    vi.advanceTimersByTime(1001);
    await expect(timedOut).rejects.toBeInstanceOf(ProxyPoolError);

    const controller = new AbortController();
    const aborted = pool.acquire({ signal: controller.signal });
    controller.abort(new Error('stop'));
    await expect(aborted).rejects.toThrow('stop');
  });
});

describe('health', () => {
  function track(pool: ProxyPool): { retired: IProxyPoolEvents['retired'][]; restored: string[] } {
    const events: ReturnType<typeof track> = { retired: [], restored: [] };
    pool.on('retired', x => events.retired.push(x));
    pool.on('restored', x => events.restored.push(x.proxy));
    return events;
  }

  it('rests a proxy after consecutive failures and restores it after the cooldown', async () => {
    vi.useFakeTimers();
    const pool = createPool({
      proxies: [urls[0], urls[1]],
      failureThreshold: 3,
      cooldownMs: 10e3,
      cooldownJitter: 0,
    });
    const events = track(pool);
    const lease = await pool.acquire();
    lease.report('proxy-error');
    lease.report('ok'); // a success breaks the run
    lease.report('proxy-error');
    lease.report('blocked');
    expect(events.retired).toHaveLength(0);
    lease.report('proxy-error');
    expect(events.retired).toEqual([
      expect.objectContaining({ proxy: urls[0], reason: 'proxy-error', restMs: 10e3 }),
    ]);
    expect(pool.stats()[0]).toMatchObject({
      state: 'resting',
      proxyErrors: 3,
      blocked: 1,
      successes: 1,
      timesRested: 1,
    });

    // late reports from sessions that started earlier don't extend the rest
    lease.report('proxy-error');
    expect(events.retired).toHaveLength(1);

    expect(await acquireNames(pool, 2)).toEqual([urls[1], urls[1]]);

    vi.advanceTimersByTime(10e3);
    expect(events.restored).toEqual([urls[0]]);
    expect(pool.stats()[0].state).toBe('available');
  });

  it('doubles the rest each time up to the cap, and a success resets it', async () => {
    vi.useFakeTimers();
    const pool = createPool({
      proxies: [urls[0]],
      failureThreshold: 2,
      cooldownMs: 1e3,
      maxCooldownMs: 3e3,
      cooldownJitter: 0,
    });
    const events = track(pool);
    const lease = await pool.acquire();
    lease.report('proxy-error');
    lease.report('proxy-error');
    vi.advanceTimersByTime(1e3);
    // restored on probation: one failure sends it back
    lease.report('proxy-error');
    vi.advanceTimersByTime(2e3);
    lease.report('proxy-error');
    vi.advanceTimersByTime(3e3);
    lease.report('proxy-error');
    expect(events.retired.map(x => x.restMs)).toEqual([1e3, 2e3, 3e3, 3e3]);

    vi.advanceTimersByTime(3e3);
    lease.report('ok');
    lease.report('proxy-error');
    lease.report('proxy-error');
    expect(events.retired.map(x => x.restMs)).toEqual([1e3, 2e3, 3e3, 3e3, 1e3]);
  });

  it('shortens rests by up to the jitter', async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(1);
    const pool = createPool({ proxies: [urls[0]], failureThreshold: 1, cooldownMs: 10e3 });
    const events = track(pool);
    (await pool.acquire()).report('proxy-error');
    expect(events.retired[0].restMs).toBe(7500);
  });

  it('hands a proxy that comes back to a waiting acquire', async () => {
    vi.useFakeTimers();
    const pool = createPool({ proxies: [urls[0]], failureThreshold: 1, cooldownMs: 5e3 });
    const lease = await pool.acquire();
    lease.report('proxy-error');
    lease.release();
    const waiting = pool.acquire();
    vi.advanceTimersByTime(5e3);
    await expect(waiting).resolves.toMatchObject({ name: urls[0] });
  });

  it('rests a proxy at once when its exit is wrong', async () => {
    const pool = createPool({ proxies: [urls[0]], failureThreshold: 5 });
    const events = track(pool);
    (await pool.acquire()).report('exit-mismatch');
    expect(events.retired).toMatchObject([{ reason: 'exit-mismatch' }]);
    expect(pool.stats()[0].exitMismatches).toBe(1);
  });
});

describe('exit checks', () => {
  const tagged = [
    { url: urls[0], tags: { country: 'US', kind: 'residential' } },
    { url: urls[1], tags: { kind: 'datacenter' } },
  ];

  it('asks for a check on first use and after each rest', async () => {
    vi.useFakeTimers();
    const pool = createPool({
      proxies: tagged,
      verifyExit: true,
      failureThreshold: 1,
      cooldownMs: 1e3,
    });
    const first = await pool.acquire({ tags: { country: 'US' } });
    expect(first.exitCheck).toEqual({ countryCode: 'US', rejectHostingNetwork: true });
    first.exitVerified!();
    const second = await pool.acquire({ tags: { country: 'US' } });
    expect(second.exitCheck).toBeUndefined();

    second.report('proxy-error');
    vi.advanceTimersByTime(1e3);
    const afterRest = await pool.acquire({ tags: { country: 'US' } });
    expect(afterRest.exitCheck).toEqual({ countryCode: 'US', rejectHostingNetwork: true });

    // nothing to check a proxy without country or residential kind against
    const datacenter = await pool.acquire({ tags: { kind: 'datacenter' } });
    expect(datacenter.exitCheck).toBeUndefined();
  });

  it('can check every session', async () => {
    const pool = createPool({ proxies: tagged, verifyExit: 'every-session' });
    const first = await pool.acquire({ tags: { country: 'US' } });
    first.exitVerified!();
    const second = await pool.acquire({ tags: { country: 'US' } });
    expect(second.exitCheck).toEqual({ countryCode: 'US', rejectHostingNetwork: true });
  });

  it('asks for no check unless verifyExit is set', async () => {
    const pool = createPool({ proxies: tagged });
    expect((await pool.acquire()).exitCheck).toBeUndefined();
  });
});

describe('credentials', () => {
  it('never shows a password in names, stats, events, errors or logs of a lease', async () => {
    vi.useFakeTimers();
    const pool = createPool({
      proxies: [
        'http://user1:hunter2@a.test:8001',
        'socks5://user2:hunter2@b.test:1080',
        { url: ({ sessionKey }) => `http://gw-${sessionKey}:hunter2@gw.test:9000` },
      ],
      failureThreshold: 1,
      maxSessionsPerProxy: 1,
      whenExhausted: 'throw',
    });
    const seen: unknown[] = [];
    pool.on('retired', x => seen.push(x));
    pool.on('restored', x => seen.push(x));

    const leases = [await pool.acquire(), await pool.acquire(), await pool.acquire()];
    expect(leases.map(x => x.name)).toEqual([
      'http://user1@a.test:8001',
      'socks5://user2@b.test:1080',
      'proxy-3',
    ]);
    expect(leases[0].url).toBe('http://user1:hunter2@a.test:8001');
    for (const lease of leases) lease.report('proxy-error');
    vi.advanceTimersByTime(60e3);
    const error = await pool.acquire().catch(x => x);

    const everything = [
      ...seen,
      pool.stats(),
      ...leases.map(x => JSON.stringify(x)),
      ...leases.map(x => inspect(x)),
      inspect(pool),
      error,
      String(error),
    ];
    for (const item of everything) {
      expect(typeof item === 'string' ? item : JSON.stringify(item)).not.toContain('hunter2');
    }
  });

  it('redacts urls it cannot parse', () => {
    expect(redactProxyUrl('not a url user:hunter2@host:1')).toBe('[redacted]@host:1');
    expect(redactProxyUrl('https://u:p@h.test')).toBe('https://u@h.test');
  });
});

it('rejects bad options', () => {
  expect(() => new ProxyPool({ proxies: [] })).toThrow('at least one proxy');
  expect(() => new ProxyPool({ proxies: urls, maxSessionsPerProxy: 0 })).toThrow('1 or more');
});

describe('lease bookkeeping', () => {
  it.each([false, true])(
    'does not charge a throwing URL factory to the proxy (queued: %s)',
    async queued => {
      const pool = createPool({
        proxies: [
          {
            url: ({ stickyKey }) => {
              if (!stickyKey) throw new Error('missing key');
              return urls[0];
            },
          },
        ],
        maxSessionsPerProxy: 1,
        acquireTimeoutMs: 0,
      });
      const holder = queued ? await pool.acquire({ stickyKey: 'owner' }) : undefined;
      const bad = expect(pool.acquire()).rejects.toThrow('missing key');
      holder?.release();
      await bad;
      expect(pool.stats()[0]).toMatchObject({ activeSessions: 0, leases: queued ? 1 : 0 });
      (await pool.acquire({ stickyKey: 'next' })).release();
    },
  );

  it('serves a waiting sticky key on another proxy as soon as its proxy rests', async () => {
    const pool = createPool({
      proxies: urls.slice(0, 2),
      maxSessionsPerProxy: 1,
      failureThreshold: 1,
    });
    const request = { stickyKey: 'account' };
    const holder = await pool.acquire(request);
    const waiting = pool.acquire(request);
    holder.report('proxy-error');
    const immediate = await Promise.race([waiting, Promise.resolve(null)]);
    holder.release();
    const next = await waiting;
    expect(immediate).toBe(next);
    expect(next.name).toBe(urls[1]);
    next.release();
  });

  it('orders LRU leases within a single clock tick without changing public timestamps', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(12345);
    const pool = createPool({ proxies: urls, strategy: 'least-recently-used' });
    const leases = await Promise.all(Array.from({ length: 30 }, () => pool.acquire()));
    expect(pool.stats().map(s => s.leases)).toEqual([10, 10, 10]);
    expect(pool.stats().map(s => s.lastAcquiredAt?.getTime())).toEqual([12345, 12345, 12345]);
    for (const lease of leases) lease.release();
  });

  it('ignores a late verification from before the last rest', async () => {
    vi.useFakeTimers();
    const pool = createPool({
      proxies: [{ url: urls[0], tags: { country: 'DE' } }],
      verifyExit: 'first-use',
      cooldownMs: 10,
      cooldownJitter: 0,
      failureThreshold: 1,
    });
    const old = await pool.acquire();
    const failing = await pool.acquire();
    failing.report('proxy-error');
    failing.release();
    await vi.advanceTimersByTimeAsync(10);
    old.exitVerified?.();
    old.release();
    const current = await pool.acquire();
    expect(current.exitCheck).toEqual({ countryCode: 'DE' });
    current.exitVerified?.();
    current.release();
    const verified = await pool.acquire();
    expect(verified.exitCheck).toBeUndefined();
    verified.release();
  });
});

test('an aborted acquisition never consumes a free slot', async () => {
  const pool = createPool({ proxies: urls });
  const controller = new AbortController();
  controller.abort(new Error('cancelled'));
  await expect(pool.acquire({ signal: controller.signal })).rejects.toBe(controller.signal.reason);
});
