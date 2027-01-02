import { PassThrough } from 'node:stream';
import * as Path from 'node:path';
import CdpPipe from '../lib/CdpPipe';
import ControlBrowser from '../lib/ControlBrowser';
import { ControlRunnerFactory } from '../lib/doubleAgentRunners';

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

test.each([
  [200, []],
  [500, ['control agent plugin /page: status 500']],
])('the control reports the status of a page it opens (%i)', async (status, errors) => {
  const reader = new PassThrough();
  const writer = new PassThrough();
  const reply = (message: object): boolean => reader.write(`${JSON.stringify(message)}\0`);
  const results: Record<string, object> = {
    'Target.getTargets': { targetInfos: [{ type: 'page', targetId: 't' }] },
    'Target.attachToTarget': { sessionId: 's' },
    'Page.getFrameTree': { frameTree: { frame: { id: 'f', url: 'about:blank' } } },
  };
  writer.on('data', (chunk: Buffer) => {
    for (const text of chunk.toString().split('\0').filter(Boolean)) {
      const { id, method } = JSON.parse(text);
      if (method === 'Page.navigate') {
        const params = { type: 'Document', frameId: 'f', response: { status } };
        reply({ method: 'Network.responseReceived', sessionId: 's', params });
        reply({ method: 'Page.loadEventFired', sessionId: 's', params: {} });
      }
      reply({ id, result: results[method] ?? {} });
    }
  });
  const open = vi
    .spyOn(ControlBrowser.prototype, 'openForDriving')
    .mockResolvedValue(new CdpPipe(writer, reader));
  try {
    const factory = new ControlRunnerFactory('unused', [], []);
    const runner = await factory.spawnRunner();
    await runner.run({
      userAgentId: 'agent',
      pagesByPlugin: { plugin: [{ url: 'http://localhost/page' }] },
    } as any);
    expect(factory.errors).toEqual(errors);
  } finally {
    open.mockRestore();
    reader.destroy();
  }
});
