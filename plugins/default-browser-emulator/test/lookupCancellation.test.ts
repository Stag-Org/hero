import { createServer } from 'node:http';
import { once } from 'node:events';
import { AddressInfo } from 'node:net';
import lookupPublicIp from '../lib/helpers/lookupPublicIp';

test.each(['partial', 'stall'])('a %s response closes and rejects exactly once', async mode => {
  const controller = new AbortController();
  const server = createServer((req, res) => {
    if (mode === 'partial') {
      res.write('unfinished', () => res.destroy());
    } else controller.abort();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const closed = once(server, 'connection').then(([socket]) => once(socket, 'close'));
  try {
    const { port } = server.address() as AddressInfo;
    await expect(
      lookupPublicIp(`http://127.0.0.1:${port}/`, undefined, undefined, controller.signal),
    ).rejects.toThrow();
    await closed;
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
