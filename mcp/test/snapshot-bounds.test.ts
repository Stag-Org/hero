import { createSession } from '@stag-org/hero-testing/helpers';
import { Helpers } from '@stag-org/hero-testing';

afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);
async function openLocal() {
  const server = await Helpers.runKoaServer(true);
  server.get('/fixture', ctx => {
    ctx.body = '<body><p>before</p></body>';
  });
  const { tab } = await createSession();
  await tab.goto(server.baseUrl + '/fixture');
  await tab.waitForLoad('PaintingStable');
  await tab.flushDomChanges();
  return tab;
}
import { snapshotScript, ISnapshotResult } from '../lib/snapshotScript';
async function snapshot(html: string, setup = '', maxChars = 10000) {
  const tab = await openLocal();
  await tab.getJsValue('document.body.innerHTML=' + JSON.stringify(html) + ';' + setup + ';true', {
    world: 'main',
  });
  return await tab.getJsValue<ISnapshotResult>(
    snapshotScript + '(' + JSON.stringify({ maxChars }) + ')',
    { world: 'isolated' },
  );
}
test('a detached scoped ref requests a new snapshot', async () => {
  const tab = await openLocal();
  await tab.getJsValue('document.body.innerHTML="<button>Go</button>"', { world: 'main' });
  const { outline } = await tab.getJsValue<ISnapshotResult>(snapshotScript + '({maxChars:1000})', {
    world: 'isolated',
  });
  const ref = Number(outline.match(/ref=(\d+)/)![1]);
  await tab.getJsValue("document.querySelector('button').remove();true", { world: 'main' });
  const result = await tab.getJsValue<ISnapshotResult>(
    snapshotScript + '(' + JSON.stringify({ ref, maxChars: 1000 }) + ')',
    { world: 'isolated' },
  );
  expect(result.error).toContain('new snapshot');
  expect(result.refs).toBe(0);
});
for (const limit of [5, 100, 256])
  test('only count complete references within ' + limit + ' characters', async () => {
    const { outline, refs, truncated } = await snapshot(
      '<button>Choose</button>'.repeat(24),
      '',
      limit,
    );
    expect(truncated).toBe(true);
    expect(outline.length).toBeLessThanOrEqual(limit);
    expect(refs).toBe((outline.match(/\[ref=\d+\]/g) ?? []).length);
    expect(outline).not.toMatch(/\[ref=\d*$/);
    if (limit >= 100) expect(refs).toBeGreaterThan(0);
  });

test('uses ARIA heading levels and ignores false current markers', async () => {
  const { outline } = await snapshot(
    '<div role="heading" aria-level="4">Chapter</div><button aria-current="false">Go</button>',
  );
  expect(outline).toContain('level=4');
  expect(outline).not.toContain('selected');
});
