import { PassThrough } from 'node:stream';
import * as Path from 'node:path';
import CdpPipe from '../lib/CdpPipe';
import ControlBrowser from '../lib/ControlBrowser';

test('a launch error reaches the caller before waiting for a page', async () => {
  const browser = new ControlBrowser(Path.join(__dirname, 'nonexistent-browser'));
  await expect(browser.open('about:blank')).rejects.toMatchObject({ code: 'ENOENT' });
  await browser.close();
});
test('closing the reader rejects and removes all pending event listeners', async () => {
  const reader = new PassThrough();
  const pipe = new CdpPipe(new PassThrough(), reader);
  const pending = pipe.waitForEvent('load', 'session', 60000);
  reader.destroy();
  await expect(pending).rejects.toThrow('control browser closed');
  expect(pipe.listenerCount('load')).toBe(0);
  await expect(pipe.waitForEvent('load', 'session', 60000)).rejects.toThrow(
    'control browser closed',
  );
});
