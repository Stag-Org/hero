import { promises as nodeDns } from 'dns';
import { Dns } from '../lib/Dns';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  Dns.dnsEntries.clear();
});

test('a timed-out system lookup is not cached (#211)', async () => {
  // setImmediate stays real: the test waits on it
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
  });
  const lookup = vi
    .spyOn(nodeDns, 'lookup')
    .mockImplementationOnce(() => new Promise(() => null) as any)
    .mockImplementationOnce(async () => [{ address: '127.0.0.2', family: 4 }] as any);

  const dns = new Dns(null);
  const slow = dns.lookupIp('slow-dns.test');
  // let the lookup start its 10 s timer, then pass it
  for (let i = 0; i < 5; i += 1) await new Promise(setImmediate);
  vi.advanceTimersByTime(10e3 + 1);
  await expect(slow).rejects.toThrow();
  expect(dns['entries'].has('slow-dns.test')).toBe(false);

  await expect(dns.lookupIp('slow-dns.test')).resolves.toBe('127.0.0.2');
  expect(lookup).toHaveBeenCalledTimes(2);
});

test('resolver sessions do not share completed answers or pending lookups', async () => {
  const lookup = vi
    .spyOn(nodeDns, 'lookup')
    .mockResolvedValueOnce([{ address: '127.0.0.1', family: 4 }] as any)
    .mockResolvedValueOnce([{ address: '127.0.0.2', family: 4 }] as any);
  const a = new Dns();
  const b = new Dns();
  expect(await Promise.all([a.lookupIp('local.test'), b.lookupIp('local.test')])).toEqual([
    '127.0.0.1',
    '127.0.0.2',
  ]);
  expect(await b.lookupIp('local.test')).toBe('127.0.0.2');
  expect(lookup).toHaveBeenCalledTimes(2);
});

test('a zero TTL is valid once without a system fallback', async () => {
  const resolver = new Dns();
  resolver['dnsSettings'].dnsOverTlsConnection = {};
  const lookupARecords = vi.fn(async () => ({
    answers: [{ type: 'A', ttl: 0, data: '127.0.0.3' }],
  }));
  resolver.socket = { lookupARecords } as any;
  const system = vi.spyOn(nodeDns, 'lookup').mockRejectedValue(new Error('not expected'));
  for (let i = 0; i < 2; i++) expect(await resolver.lookupIp('zero.test')).toBe('127.0.0.3');
  expect(lookupARecords).toHaveBeenCalledTimes(2);
  expect(system).not.toHaveBeenCalled();
});
