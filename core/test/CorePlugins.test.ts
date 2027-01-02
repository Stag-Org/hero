import * as Fs from 'node:fs';
import * as Os from 'node:os';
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

test.each([true, false])('requires an exact dependency export (present=%s)', present => {
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'hero-plugin-'));
  const file = Path.join(Fs.realpathSync(dir), 'multi.cjs');
  const original = Core.allowDynamicPluginLoading;
  const hook = vi.fn();
  try {
    Core.allowDynamicPluginLoading = true;
    Fs.writeFileSync(
      file,
      `
      class Helper { static type = 'CorePlugin'; static id = 'helper'; id = 'helper'; }
      class Requested { static type = 'CorePlugin'; static id = __filename; id = __filename; }
      module.exports = { Helper, Requested: ${present ? 'Requested' : 'undefined'} };
    `,
    );
    const agent = { logger: { createChild: () => ({ info: vi.fn() }) }, hook };
    const load = () => new CorePlugins(agent as any, { dependencyMap: { client: [file] } }, {});
    if (present) {
      expect(load().instances.map(p => p.id)).toEqual([file]);
    } else {
      expect(load).toThrow(/Could not find/);
      expect(hook).not.toHaveBeenCalled();
    }
  } finally {
    Core.allowDynamicPluginLoading = original;
    Fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a retained plugin summary reads options from the resumed session', () => {
  let current: any = { id: 'existing', options: { defaultJsWorld: 'isolated' } };
  let summary: any;
  class Reader extends Sample {
    constructor(options: any) {
      super();
      summary = options.sessionSummary;
    }
  }
  const agent = { logger: { createChild: () => ({}) }, hook: vi.fn() };
  const plugins = new CorePlugins(
    agent as any,
    { getSessionSummary: () => current },
    { sample: Reader as any },
  );
  expect(summary.options.defaultJsWorld).toBe('isolated');
  current = { id: 'existing', options: { defaultJsWorld: 'main' } };
  expect(summary.options.defaultJsWorld).toBe('main');
  plugins.cleanup();
  expect(summary.id).toBeNull();
});
