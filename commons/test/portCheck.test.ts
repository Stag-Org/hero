import { EventEmitter } from 'node:events';
import { isPortInUse } from '../lib/utils';

afterEach(() => {
  vi.restoreAllMocks();
});

function setIpv6Error(code: string) {
  const net = require('net');
  vi.spyOn(net, 'createServer').mockImplementation(() => {
    const server = Object.assign(new EventEmitter(), {
      close: vi.fn(),
      unref: vi.fn(),
      listen(_port: number, host: string) {
        if (host === '::') server.emit('error', Object.assign(new Error(code), { code }));
        else server.emit('listening');
      },
    });
    return server;
  });
}
test.each(['EAFNOSUPPORT', 'EADDRNOTAVAIL'])(
  'an unavailable IPv6 wildcard (%s) does not hide a free IPv4 port',
  async code => {
    setIpv6Error(code);
    await expect(isPortInUse(1818)).resolves.toBe(false);
  },
);
test('preserves actual IPv6 conflicts and other errors', async () => {
  setIpv6Error('EADDRINUSE');
  await expect(isPortInUse(1818)).resolves.toBe(true);
  setIpv6Error('EACCES');
  await expect(isPortInUse(1818)).rejects.toThrow('EACCES');
});
