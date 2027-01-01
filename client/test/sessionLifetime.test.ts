import Resolvable from '@stag-org/commons/lib/Resolvable';
import TimeoutError from '@stag-org/commons/interfaces/TimeoutError';
import { Helpers } from '@stag-org/hero-testing';
import Hero, { ProxyPool, IProxyLease } from '../index';
import CoreSessions from '../lib/CoreSessions';
import CallsiteLocator from '../lib/CallsiteLocator';
import MockConnectionToCore from './_MockConnectionToCore';

afterAll(Helpers.afterAll);
afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  await Helpers.afterEach();
});

function setup(keepAlive = false): MockConnectionToCore {
  let count = 0;
  const connection = new MockConnectionToCore(({ command, messageId, args }) => {
    let data: any = {};
    if (command === 'Core.connect') data.maxConcurrency = 1;
    if (command === 'Core.createSession')
      data = { sessionId: String(++count), tabId: 1, frameId: 1 };
    if (command === 'Session.close') data.didKeepAlive = keepAlive && !args?.[0];
    if (command === 'Events.addEventListener') data.listenerId = String(messageId);
    return { responseId: messageId, data };
  });
  Helpers.onClose(() => connection.disconnect());
  return connection;
}

const tick = (): Promise<void> => new Promise(resolve => setImmediate(resolve));

it('expires a live session, rejects commands and hands its only slot to the next request', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const connection = setup();
  const sessions = new CoreSessions(connection, 1, 100);
  const first = await sessions.create({}, new CallsiteLocator());
  await vi.advanceTimersByTimeAsync(60);
  const next = sessions.create({}, new CallsiteLocator());
  void next.catch(() => null);
  await vi.advanceTimersByTimeAsync(40);
  await tick();
  expect(sessions.get(first.sessionId)).toBeUndefined();
  expect(
    connection.outgoingSpy.mock.calls
      .filter(([p]) => p.command === 'Session.close')
      .map(([p]) => p.args),
  ).toEqual([[true]]);
  await expect(first.firstTab.mainFrameEnvironment.getFrameMeta()).rejects.toBeInstanceOf(
    TimeoutError,
  );
  const second = await next;
  expect(second.sessionId).not.toBe(first.sessionId);
  await second.close();
  await vi.advanceTimersByTimeAsync(200);
  expect(
    connection.outgoingSpy.mock.calls.filter(([p]) => p.command === 'Session.close'),
  ).toHaveLength(2);
});

it('counts time before the first command and releases the proxy on expiry', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const connectionToCore = setup();
  connectionToCore.options.instanceTimeoutMillis = 100;
  const pool = new ProxyPool({ proxies: ['http://example.test:8080'] });
  const hero = new Hero({ connectionToCore, upstreamProxyUrl: pool });
  await vi.advanceTimersByTimeAsync(80);
  await hero.connect();
  expect(pool.stats()[0].activeSessions).toBe(1);
  await vi.advanceTimersByTimeAsync(20);
  expect(pool.stats()[0].activeSessions).toBe(0);
  await expect(hero.connect()).rejects.toBeInstanceOf(TimeoutError);
  await hero.close();
});

it.each(['session', 'proxy'])(
  'can close while waiting on a %s without closing the owner first',
  async kind => {
    const connectionToCore = setup();
    const pool = new ProxyPool({
      proxies: ['http://example.test:8080'],
      maxSessionsPerProxy: 1,
      acquireTimeoutMs: 0,
    });
    const options = { connectionToCore, upstreamProxyUrl: kind === 'proxy' ? pool : undefined };
    const owner = new Hero(options);
    const waiter = new Hero(options);
    await owner.connect();
    const started = waiter.connect().then(
      () => 'created',
      () => 'cancelled',
    );
    await tick();
    const close = waiter.close();
    const closedFirst = await Promise.race([close.then(() => true), tick().then(() => false)]);
    await owner.close();
    await close;
    expect(closedFirst).toBe(true);
    expect(await started).toBe('cancelled');
    await tick();
    expect(
      connectionToCore.outgoingSpy.mock.calls.filter(([p]) => p.command === 'Core.createSession'),
    ).toHaveLength(1);
    expect(pool.stats()[0].activeSessions).toBe(0);
    pool.close();
  },
);

it('settles the original keep-alive close on transport loss without a remote event', async () => {
  vi.stubEnv('ULX_CLI_NOPROMPT', '1');
  const connectionToCore = setup(true);
  const hero = new Hero({ connectionToCore, sessionKeepAlive: true });
  await hero.connect();
  const closed = hero.close();
  await tick();
  expect(
    connectionToCore.outgoingSpy.mock.calls.some(
      ([p]) => p.command === 'Events.addEventListener' && p.args[1] === 'close',
    ),
  ).toBe(true);
  connectionToCore.transport.disconnect();
  await tick();
  expect(await Promise.race([closed.then(() => true), tick().then(() => false)])).toBe(true);
  expect(connectionToCore.hasActiveSessions()).toBe(false);
});

it('returns a lease delivered after close even if the provider ignored cancellation', async () => {
  const pending = new Resolvable<IProxyLease>();
  const connectionToCore = setup();
  const hero = new Hero({ connectionToCore, upstreamProxyUrl: { acquire: () => pending.promise } });
  const started = hero.connect().catch(error => error);
  await tick();
  const closing = hero.close();
  const closedFirst = await Promise.race([closing.then(() => true), tick().then(() => false)]);
  const release = vi.fn();
  pending.resolve({ name: 'late', url: 'http://example.test', tags: {}, release, report: vi.fn() });
  await closing;
  expect(closedFirst).toBe(true);
  expect(await started).toBeInstanceOf(Error);
  expect(release).toHaveBeenCalledTimes(1);
  expect(connectionToCore.outgoingSpy).not.toHaveBeenCalled();
});

it('rejects a command still running at the deadline', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const connection = setup();
  const session = await new CoreSessions(connection, 1, 100).create({}, new CallsiteLocator());
  const response = new Resolvable();
  vi.spyOn(connection, 'sendRequest').mockImplementationOnce(() => response.promise);
  const result = session.getHeroMeta().catch(error => error);
  await vi.advanceTimersByTimeAsync(100);
  const outcome = await Promise.race([result, tick()]);
  response.resolve({});
  await session.close();
  expect(outcome).toBeInstanceOf(TimeoutError);
});
