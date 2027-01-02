import Session from '../lib/HeroMcpSession';
function browser(maxPages = 2) {
  let epoch = 0;
  const tab: any = {
    url: 'about:blank',
    document: { title: 'main' },
    waitForMillis: async () => {},
    waitForPaintingStable: async () => {},
    getJsValue: async (script: string) =>
      script.includes('options.maxChars')
        ? { url: tab.url, title: 'main', outline: '[ref=1]', refs: 1, nodeIds: [1] }
        : epoch,
    goBack: vi.fn(async () => {}),
  };
  const hero: any = {
    activeTab: tab,
    tabs: [tab],
    goto: vi.fn(async (target: string) => {
      tab.url = target;
      epoch++;
    }),
    goBack: vi.fn(async () => {
      tab.url = 'https://example.test/old';
      epoch++;
    }),
  };
  const session = new Session({ maxPages });
  vi.spyOn(session, 'getHero').mockResolvedValue(hero);
  vi.spyOn(session as any, 'getElement').mockResolvedValue({});
  const act = async (fn: () => void) => {
    await session.snapshot();
    return (session as any).act(async () => {
      fn();
    }, 1);
  };
  return { session, hero, tab, act };
}
const url = 'https://example.test/';
test('two startup requests cannot share one remaining allowance', async () => {
  const { session, hero } = browser(1);
  const results = await Promise.allSettled([session.navigate(url), session.navigate(url)]);
  expect(hero.goto).toHaveBeenCalledTimes(1);
  expect(results.filter(x => x.status === 'rejected')).toHaveLength(1);
});
test('a rejected goto releases its slot', async () => {
  const { session, hero } = browser(1);
  hero.goto.mockRejectedValueOnce(new Error('not loaded'));
  await expect(session.navigate(url)).rejects.toThrow('not loaded');
  expect(session.pagesLoaded).toBe(0);
  await session.navigate(url);
  expect(session.pagesLoaded).toBe(1);
});
test('back to a new document counts', async () => {
  const { session } = browser();
  await session.navigate(url);
  await session.back();
  expect(session.pagesLoaded).toBe(2);
});
test('query updates in the same document keep the current allowance', async () => {
  const { session, tab, act } = browser(1);
  await session.navigate(url);
  await act(() => {
    tab.url = url + '?page=2';
  });
  expect(session.pagesLoaded).toBe(1);
  expect(tab.goBack).not.toHaveBeenCalled();
});
for (const max of [1, 2])
  test('a new document in a separate tab respects limit ' + max, async () => {
    const { session, hero, tab, act } = browser(max);
    await session.navigate(url);
    const next = { ...tab, close: vi.fn(async () => {}), url: url + 'next' };
    await act(() => hero.tabs.push(next));
    expect(session.pagesLoaded).toBe(max);
    expect(next.close).toHaveBeenCalledTimes(max === 1 ? 1 : 0);
  });
