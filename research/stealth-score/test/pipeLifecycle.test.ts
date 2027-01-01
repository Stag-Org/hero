import { PassThrough } from 'stream';
import CdpPipe from '../lib/CdpPipe';
test('closing the pipe settles event waits immediately', async () => {
  const reader = new PassThrough();
  const pipe = new CdpPipe(new PassThrough(), reader);
  const event = pipe.waitForEvent('ready', 'session', 30000);
  reader.destroy();
  await expect(event).rejects.toThrow(/closed/);
  expect(pipe.listenerCount('ready')).toBe(0);
});
