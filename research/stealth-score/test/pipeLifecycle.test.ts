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

test('a silent peer cannot block shutdown and a late reply is ignored', async () => {
  const reader = new PassThrough();
  const writer = new PassThrough();
  const pipe = new CdpPipe(writer, reader, 10);
  try {
    await expect(pipe.send('silent')).rejects.toThrow('silent: command timed out');
    expect(pipe['pending'].size).toBe(0);
    reader.write('{"id":1,"result":"late"}\0');
    const request = pipe.send('respond');
    reader.write('{"id":2,"result":"ok"}\0');
    await expect(request).resolves.toBe('ok');
  } finally {
    writer.destroy();
    reader.destroy();
  }
});
