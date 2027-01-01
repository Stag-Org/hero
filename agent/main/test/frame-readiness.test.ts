import FramesManager from '../lib/FramesManager';
import InjectedScripts from '../lib/InjectedScripts';

afterEach(() => vi.restoreAllMocks());
test.each(['child', 'changed', 'loading', 'interactive', 'complete'])(
  'initial readiness belongs to its document (%s)',
  async mode => {
    vi.spyOn(InjectedScripts, 'install').mockResolvedValue(undefined);
    const lifecycle = vi.fn();
    const manager = Object.create(FramesManager.prototype);
    const source = {
      id: 'source',
      send: async (name: string) => {
        if (name === 'Page.getFrameTree')
          return {
            frameTree: { frame: { id: mode === 'child' ? 'child' : 'page', loaderId: 'old' } },
          };
        return {
          result: { value: mode === 'interactive' || mode === 'loading' ? mode : 'complete' },
        };
      },
    };
    const primary = mode === 'child' ? {} : source;
    const page = {
      id: 'page',
      securityOrigin: 'https://example.org',
      devtoolsSession: primary,
      activeLoaderId: 'old',
      activeLoader: { lifecycle: {} },
      onLifecycleEvent: lifecycle,
      runPendingNewDocumentScripts: async () => {},
    };
    Object.assign(manager, {
      mainFrameId: 'page',
      framesById: new Map([['page', page]]),
      frameReadiness: new Map(),
      devtoolsSession: primary,
      events: { group: vi.fn(), on: vi.fn(), once: vi.fn() },
      isolatedCallbacks: { install: vi.fn() },
      recurseFrameTree: vi.fn(),
    });
    await manager.initialize(source);
    if (mode === 'changed') page.activeLoaderId = 'new';
    await new Promise(setImmediate);
    await new Promise(setImmediate);
    if (mode === 'interactive' || mode === 'complete') {
      expect(lifecycle).toHaveBeenCalledExactlyOnceWith(
        mode === 'interactive' ? 'DOMContentLoaded' : 'load',
        undefined,
        'old',
      );
    } else expect(lifecycle).not.toHaveBeenCalled();
  },
);
