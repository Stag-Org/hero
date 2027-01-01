import * as Path from 'node:path';
import requirePlugins from '@stag-org/hero-plugin-utils/lib/utils/requirePlugins';
import Core from '../index';
import CorePlugins from '../lib/CorePlugins';

const configure = vi.fn();
class Sample {
  static id = 'sample';
  id = 'sample';
  configure = configure;
}
function create(active: boolean, required: boolean): CorePlugins {
  const agent = {
    emulationProfile: {},
    logger: { createChild: () => ({ warn: vi.fn() }) },
    hook: (p: Sample) => p.configure({}),
  };
  return new CorePlugins(
    agent as any,
    { pluginConfigs: { sample: active }, dependencyMap: required ? { client: ['sample'] } : {} },
    { sample: Sample as any },
  );
}
test('configure runs once through the agent hook', () => {
  create(true, true);
  expect(configure).toHaveBeenCalledTimes(1);
});
test('inactive dependencies and missing commands fail explicitly', async () => {
  const original = Core.allowDynamicPluginLoading;
  try {
    for (const dynamic of [true, false]) {
      Core.allowDynamicPluginLoading = dynamic;
      expect(() => create(false, true)).toThrow(/inactive/);
      await expect(create(false, false).onPluginCommand('sample', {} as any, [])).rejects.toThrow(
        /inactive/,
      );
    }
  } finally {
    Core.allowDynamicPluginLoading = original;
  }
});
test('failed discovery is retried instead of caching an empty plugin list', () => {
  const path = Path.join(__dirname, 'never-present-plugin');
  for (let i = 0; i < 2; i += 1) expect(() => requirePlugins(path)).toThrow(/Cannot find module/);
});
