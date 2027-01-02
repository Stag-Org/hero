import IUnblockedPlugin, {
  UnblockedPluginClassDecorator,
} from '@stag-org/unblocked-specification/plugin/IUnblockedPlugin';
import IEmulationProfile from '@stag-org/unblocked-specification/plugin/IEmulationProfile';
import Plugins from '../lib/Plugins';

test('each plugin should be given a chance to pre-configure the profile', () => {
  const plugin1Activate = vi.fn();

  @UnblockedPluginClassDecorator
  class Plugins1 {
    static id = 'Plugins1';
    static shouldActivate(profile: IEmulationProfile): boolean {
      plugin1Activate();
      profile.timezoneId = 'tz1';
      return true;
    }
  }
  const plugin2Activate = vi.fn();

  @UnblockedPluginClassDecorator
  class Plugins2 {
    static id = 'Plugins2';
    static shouldActivate(profile: IEmulationProfile): boolean {
      plugin2Activate();
      expect(profile.timezoneId).toBe('tz1');
      profile.timezoneId = 'tz2';
      return true;
    }
  }

  const plugin3Activate = vi.fn();
  // It should not include Pluginss that choose not to participate
  @UnblockedPluginClassDecorator
  class Plugins3 {
    static id = 'Plugins3';
    static shouldActivate(profile: IEmulationProfile): boolean {
      plugin3Activate();
      if (profile.timezoneId === 'tz2') return false;
      return true;
    }
  }

  // It should include Pluginss that don't implement shouldActivate
  @UnblockedPluginClassDecorator
  class Plugins4 {
    static id = 'Plugins4';
  }

  const plugins = new Plugins({}, [Plugins1, Plugins2, Plugins3, Plugins4], {});

  expect(plugin1Activate).toHaveBeenCalled();
  expect(plugin2Activate).toHaveBeenCalled();
  expect(plugin3Activate).toHaveBeenCalled();
  expect(plugins.instances).toHaveLength(3);
  expect(plugins.instances.find(x => x instanceof Plugins4)).toBeTruthy();
});

test('should only allow take the last implementation of playInteractions', async () => {
  const play1Fn = vi.fn();

  @UnblockedPluginClassDecorator
  class Plugins1 {
    static id = 'Plugins1';
    playInteractions(): Promise<void> {
      play1Fn();
      return Promise.resolve();
    }
  }

  const play2Fn = vi.fn();
  @UnblockedPluginClassDecorator
  class Plugins2 {
    static id = 'Plugins2';
    playInteractions(): Promise<void> {
      play2Fn();
      return Promise.resolve();
    }
  }

  const plugins = new Plugins({}, [Plugins1, Plugins2], {});
  await plugins.playInteractions(
    [],
    vi.fn(),
    null as unknown as Parameters<typeof plugins.playInteractions>[2],
  );
  expect(play1Fn).not.toHaveBeenCalled();
  expect(play2Fn).toHaveBeenCalledTimes(1);
});

test("plugin implementations should be called in the order they're installed", async () => {
  const newPage1Fn = vi.fn();

  const callOrder: ReturnType<typeof vi.fn>[] = [];
  @UnblockedPluginClassDecorator
  class Plugins1 {
    static id = 'Plugins1';
    onNewPage(): Promise<void> {
      newPage1Fn();
      callOrder.push(newPage1Fn);
      return Promise.resolve();
    }
  }
  const newPage2Fn = vi.fn();
  @UnblockedPluginClassDecorator
  class Plugins2 {
    static id = 'Plugins2';
    onNewPage(): Promise<void> {
      newPage2Fn();
      callOrder.push(newPage2Fn);
      return Promise.resolve();
    }
  }

  const plugins = new Plugins({}, [Plugins1, Plugins2], {});
  await plugins.onNewPage({} as any);
  expect(newPage1Fn).toHaveBeenCalledTimes(1);
  expect(newPage2Fn).toHaveBeenCalledTimes(1);
  expect(callOrder).toEqual([newPage1Fn, newPage2Fn]);
});

test('should pass config to correct plugin', async () => {
  const plugin1Config = { plugin1: true };
  const plugin2Config = { plugin2: true };

  @UnblockedPluginClassDecorator
  class Plugins1 {
    static id = 'Plugins1';

    constructor(_emulationProfile: IEmulationProfile, config?: typeof plugin1Config) {
      expect(config).toEqual(plugin1Config);
    }
  }

  @UnblockedPluginClassDecorator
  class Plugins2 implements IUnblockedPlugin {
    static id = 'Plugins2';

    constructor(emulationProfile: IEmulationProfile, config?: typeof plugin1Config) {
      expect(config).toEqual(plugin2Config);
    }
  }

  const _plugins = new Plugins({}, [Plugins1, Plugins2], {
    [Plugins1.id]: plugin1Config,
    [Plugins2.id]: plugin2Config,
  });
});

test('should disable plugin if config = false', async () => {
  @UnblockedPluginClassDecorator
  class Plugins1 {
    static id = 'Plugins1';
  }

  class Plugins2 {
    static id = 'Plugins2';
  }

  const plugins = new Plugins({}, [Plugins1, Plugins2], {
    [Plugins1.id]: true,
    [Plugins2.id]: false,
  });

  expect(plugins.instances).toHaveLength(1);
});

test('should skip shouldEnabled if config = true', async () => {
  const shouldActivate1 = vi.fn();
  const shouldActivate2 = vi.fn();

  @UnblockedPluginClassDecorator
  class Plugins1 {
    static id = 'Plugins1';

    static shouldActivate(): boolean {
      shouldActivate1();
      return false;
    }
  }

  @UnblockedPluginClassDecorator
  class Plugins2 {
    static id = 'Plugins2';

    static shouldActivate(): boolean {
      shouldActivate2();
      return false;
    }
  }

  const plugins = new Plugins({}, [Plugins1, Plugins2], {
    [Plugins1.id]: true,
    [Plugins2.id]: undefined,
  });

  expect(shouldActivate1).not.toHaveBeenCalled();
  expect(shouldActivate2).toHaveBeenCalled();
  expect(plugins.instances).toHaveLength(1);
});

test('copies only the emulation settings of the options onto the profile', () => {
  @UnblockedPluginClassDecorator
  class Plugins1 {
    static id = 'Plugins1';
  }

  const options = {
    timezoneId: 'Asia/Tokyo',
    locale: 'de-DE',
    browserEngine: {
      name: 'chrome',
      fullVersion: '158.0.0.0',
      executablePath: '/bin/sh',
      launchArguments: ['-c', 'exit 0'],
    },
    userAgentOption: { string: 'set in options' },
    options: { noChromeSandbox: true },
  } as IEmulationProfile['options'];
  const plugins = new Plugins({ options }, [Plugins1], {});

  expect(plugins.profile.timezoneId).toBe('Asia/Tokyo');
  expect(plugins.profile.locale).toBe('de-DE');
  expect(plugins.profile.browserEngine).toBeUndefined();
  expect(plugins.profile.userAgentOption).toBeUndefined();
  expect(plugins.profile.options).toBe(options);
});

test.each([
  'beforeHttpRequestBody',
  'beforeHttpResponseBody',
  'websiteHasFirstPartyInteraction',
] as const)('%s runs hook replacements in order', async name => {
  const plugins = Object.create(Plugins.prototype);
  const steps: number[] = [];
  plugins.hooksByName = {
    [name]: [
      async () => {
        await Promise.resolve();
        steps.push(1);
      },
      async () => {
        steps.push(2);
      },
    ],
  };
  await plugins[name]({});
  expect(steps).toEqual([1, 2]);
});

test('injected providers receive panel metadata and close exactly once', async () => {
  const plugins = new Plugins({}, [], {});
  const onClose = vi.fn();
  const onDevtoolsPanelAttached = vi.fn();
  plugins.hook({ onClose, onDevtoolsPanelAttached } as any);
  const info = { targetId: 'panel' };
  const session = {} as any;
  const attach = plugins.onDevtoolsPanelAttached.bind(plugins) as (...args: any[]) => Promise<void>;
  await attach(session, info);
  plugins.onClose();
  plugins.onClose();
  expect.soft(onDevtoolsPanelAttached).toHaveBeenCalledWith(session, info);
  expect(onClose).toHaveBeenCalledTimes(1);
});

test('first party interaction rejections reach the response handler', async () => {
  const plugins = Object.create(Plugins.prototype);
  plugins.hooksByName = {
    websiteHasFirstPartyInteraction: [
      async () => {
        throw new Error('interaction failed');
      },
    ],
  };
  await expect(
    plugins.websiteHasFirstPartyInteraction(new URL('https://example.org')),
  ).rejects.toThrow('interaction failed');
});

test('addDomOverride reaches a plugin hooked after the constructor plugins', () => {
  const first = vi.fn(() => false);
  const hooked = vi.fn(() => true);
  class Declines {
    static id = 'declines';
    addDomOverride = first;
  }
  const plugins = new Plugins({}, [Declines], {});
  expect(plugins.addDomOverride('page', 'script', {})).toBe(false);

  plugins.hook({ addDomOverride: hooked } as any);
  const callback = vi.fn();
  expect(plugins.addDomOverride('page', 'script', { callbackName: 'cb' }, callback)).toBe(true);
  expect(first).toHaveBeenCalledTimes(2);
  expect(hooked).toHaveBeenCalledExactlyOnceWith(
    'page',
    'script',
    { callbackName: 'cb' },
    callback,
  );
});
