import ChromeEngine from '../lib/ChromeEngine';
import Plugins from '../lib/Plugins';

function profile() {
  return { browserEngine: {} as any, logger: { warn: vi.fn() } as any };
}

afterEach(() => vi.restoreAllMocks());
test('omit undefined hooks while binding present functions', async () => {
  const plugins = new Plugins(profile());
  const called = vi.fn();
  const optional = {
    onNewPage: undefined,
    onClose() {
      called(this);
    },
  };
  plugins.hook(optional);
  await plugins.onNewPage({} as any);
  plugins.onClose();
  expect(called).toHaveBeenCalledWith(optional);
});
test('one failing close cannot strand a second hook', () => {
  const p = profile();
  const close = vi.fn();
  class Broken {
    static id = 'broken';
    onClose() {
      throw new Error('bad close');
    }
  }
  class Other {
    static id = 'other';
    onClose = close;
  }
  const plugins = new Plugins(p, [Broken, Other]);
  plugins.onClose();
  plugins.onClose();
  expect(close).toHaveBeenCalledTimes(1);
  expect(p.logger.warn).toHaveBeenCalledTimes(1);
});
test('release created instances if a later constructor throws', () => {
  const close = vi.fn();
  class First {
    static id = 'first';
    onClose = close;
  }
  class Second {
    static id = 'second';
    constructor() {
      throw new Error('bad config');
    }
  }
  expect(() => new Plugins(profile(), [First, Second] as any)).toThrow('bad config');
  expect(close).toHaveBeenCalledTimes(1);
});
test.each(['config', 'activation'])(
  'disabled plugins still select the default engine (%s)',
  how => {
    const engine = {} as any;
    const fallback = vi.spyOn(ChromeEngine, 'default').mockReturnValue(engine);
    class Inactive {
      static id = 'log';
      static shouldActivate() {
        return false;
      }
    }
    const plugins = new Plugins({}, [Inactive] as any, how === 'config' ? { log: false } : {});
    expect(plugins.instances).toHaveLength(0);
    expect(fallback).toHaveBeenCalledOnce();
    expect(plugins.profile.browserEngine).toBe(engine);
  },
);
test('keep a configured engine when nothing activates', () => {
  const fallback = vi.spyOn(ChromeEngine, 'default');
  const config = profile();
  const plugins = new Plugins(config);
  expect(plugins.profile.browserEngine).toBe(config.browserEngine);
  expect(fallback).not.toHaveBeenCalled();
});
