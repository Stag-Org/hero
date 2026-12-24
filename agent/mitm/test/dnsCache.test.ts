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
  expect(Dns.dnsEntries.has('slow-dns.test')).toBe(false);

  await expect(dns.lookupIp('slow-dns.test')).resolves.toBe('127.0.0.2');
  expect(lookup).toHaveBeenCalledTimes(2);
});
