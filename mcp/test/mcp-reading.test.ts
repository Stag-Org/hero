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
import HeroMcpSession from '../lib/HeroMcpSession';
function reader(tab: any) {
  const s = new HeroMcpSession({ allowJavaScript: true });
  vi.spyOn(s as any, 'getTab').mockResolvedValue(tab);
  vi.spyOn(s as any, 'leaveIfNotAllowed').mockResolvedValue(undefined);
  return s;
}
test('undefined evaluation still provides tool text', async () => {
  const s = reader({ getJsValue: async () => undefined });
  expect(await s.evaluate('void 0')).toBe('undefined');
});
test('reads explicitly select the documented isolated world', async () => {
  const getJsValue = vi.fn(async () => ({
    refs: 0,
    title: '',
    url: 'https://example.test',
    outline: '',
  }));
  const s = reader({ getJsValue });
  await s.snapshot();
  await s.evaluate('1');
  for (const call of getJsValue.mock.calls as any[]) expect(call[1]).toEqual({ world: 'isolated' });
});
test('a short wait checks the deadline instead of oversleeping', async () => {
  let now = 100;
  const clock = vi.spyOn(Date, 'now').mockImplementation(() => now);
  try {
    const s = reader({
      getJsValue: async () => now >= 130,
      waitForMillis: async (ms: number) => {
        now += ms;
      },
    });
    await expect(s.waitFor({ ref: 1 }, 150)).resolves.toContain('Found');
    expect(now).toBeLessThanOrEqual(250);
  } finally {
    clock.mockRestore();
  }
});
test('a wait sees rendered text in an open shadow root', async () => {
  const tab = await openLocal();
  await tab.getJsValue(
    `document.querySelector('p').attachShadow({mode:'open'}).innerHTML='<b>Order placed</b>'`,
    { world: 'main' },
  );
  const s = reader({
    getJsValue: tab.getJsValue.bind(tab),
    waitForMillis: (ms: number) => new Promise(r => setTimeout(r, ms)),
  });
  await expect(s.waitFor({ text: 'Order placed' }, 500)).resolves.toContain('Found');
});
