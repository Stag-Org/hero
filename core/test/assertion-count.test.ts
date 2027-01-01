import { runInNewContext } from 'node:vm';
import { heroIncludes } from '../lib/InjectedScripts';
import FrameEnvironment from '../lib/FrameEnvironment';

for (const [value, expected] of [
  [undefined, 1],
  ['loading', 1],
  ['ready', 0],
] as const) {
  test(`count failures when the actual value is ${String(value)}`, async () => {
    const runner = runInNewContext(`${heroIncludes}\nwindow.HERO.DomAssertions`, {
      window: {},
      JsPath: { exec: async () => ({ value }) },
    });
    const owner = {
      installedDomAssertions: new Set<string>(),
      runIsolatedFn: async (op: string, id: string, batch: unknown) => {
        if (op.endsWith('.install')) return runner.install(id, batch);
        return JSON.parse(JSON.stringify(await runner.run(id)));
      },
    };
    expect(
      await FrameEnvironment.prototype.runDomAssertions.call(owner, 'batch', [
        [1, 'jspath', [['document', 'body', 'dataset', 'state']], '===', 'ready'],
      ]),
    ).toBe(expected);
  });
}
