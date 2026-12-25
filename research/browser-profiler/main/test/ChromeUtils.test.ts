import * as Net from 'net';
import { navigateDevtoolsToUrl } from '../lib/local-tooling/ChromeUtils';

async function unusedPort(): Promise<number> {
  const server = Net.createServer();
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as Net.AddressInfo;
  await new Promise(resolve => server.close(resolve));
  return port;
}

// The namespace import of chrome-remote-interface wasn't callable under the module settings since alpha.41, and
// the error was only logged, so DOM profiling waited for a page Chrome never loaded (#375)
test('a devtools connection that fails rejects, with the connection error', async () => {
  const port = await unusedPort();
  await expect(navigateDevtoolsToUrl('about:blank', port)).rejects.toMatchObject({
    code: 'ECONNREFUSED',
  });
}, 30e3);
