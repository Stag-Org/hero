import Page from '../lib/Page';

function fixture() {
  const seen = new Map<string, string | undefined>();
  const opener = Object.assign(Object.create(Page.prototype), {
    isReady: Promise.resolve(),
    popupInitializeFn: async (page: Page, params?: { windowName: string; url: string }) =>
      seen.set(page.targetId, params && params.windowName + ' ' + params.url),
  });
  const open = (name: string) =>
    opener.onWindowOpen({ url: 'https://example.org/' + name, windowName: name });
  function attach(id: string) {
    let ready!: () => void;
    const pending = new Promise<void>(r => {
      ready = r;
    });
    const init = { initialize: async () => {} };
    const page = Object.assign(Object.create(Page.prototype), {
      targetId: id,
      opener,
      networkManager: init,
      domStorageTracker: init,
      framesManager: { initialize: () => pending, main: { isDefaultUrl: false } },
      devtoolsSession: { send: async () => {} },
      browserContext: { initializePage: async () => {}, browser: { engine: {} } },
      events: { on: vi.fn() },
      logger: { stats: vi.fn() },
    });
    const done = page.initialize();
    return { ready, done };
  }
  return { open, attach, seen, opener };
}
test.each([false, true])(
  'reserve opening metadata even when the second popup initializes first (queued %s)',
  async queued => {
    const { open, attach, seen, opener } = fixture();
    open('first');
    if (queued) open('second');
    const first = attach('a');
    if (!queued) open('second');
    const second = attach('b');
    second.ready();
    await second.done;
    first.ready();
    await first.done;
    expect(seen.get('a')).toBe('first https://example.org/first');
    expect(seen.get('b')).toBe('second https://example.org/second');
    expect(opener.windowOpenParams.windowName).toBe('second');
  },
);
test('a popup without an opening event does not reuse old metadata', async () => {
  const { open, attach, seen } = fixture();
  open('reported');
  const first = attach('a');
  first.ready();
  await first.done;
  const other = attach('b');
  other.ready();
  await other.done;
  expect(seen.has('b')).toBe(true);
  expect(seen.get('b')).toBeUndefined();
});
