"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const dns_1 = require("dns");
const Dns_1 = require("../lib/Dns");
afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    Dns_1.Dns.dnsEntries.clear();
});
test('a timed-out system lookup is not cached (#211)', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
    const lookup = jest
        .spyOn(dns_1.promises, 'lookup')
        .mockImplementationOnce(() => new Promise(() => null))
        .mockImplementationOnce(async () => [{ address: '127.0.0.2', family: 4 }]);
    const dns = new Dns_1.Dns(null);
    const slow = dns.lookupIp('slow-dns.test');
    // let the lookup start its 10 s timer, then pass it
    for (let i = 0; i < 5; i += 1)
        await new Promise(setImmediate);
    jest.advanceTimersByTime(10e3 + 1);
    await expect(slow).rejects.toThrow();
    expect(Dns_1.Dns.dnsEntries.has('slow-dns.test')).toBe(false);
    await expect(dns.lookupIp('slow-dns.test')).resolves.toBe('127.0.0.2');
    expect(lookup).toHaveBeenCalledTimes(2);
});
//# sourceMappingURL=dnsCache.test.js.map