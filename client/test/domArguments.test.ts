import AwaitedPath from '@stag-org/awaited-dom/base/AwaitedPath';
import { createDOMTokenList, createSuperElement } from '@stag-org/awaited-dom/impl/create';
import { convertJsPathArgs } from '../lib/SetupAwaitedHandler';
it('preserves individual tokens and omits a missing optional force argument', async () => {
  const execJsPath = vi.fn().mockResolvedValue({ value: true });
  const list = createDOMTokenList(new AwaitedPath(null, 'list'), {
    coreFrame: Promise.resolve({ execJsPath }),
  });
  await list.add('x', 'y');
  await list.remove('x', 'y');
  await list.toggle('z');
  expect(execJsPath.mock.calls.map(([path]) => path[1])).toEqual([
    ['add', 'x', 'y'],
    ['remove', 'x', 'y'],
    ['toggle', 'z'],
  ]);
});
it('recursively converts nodes inside another lazy lookup', () => {
  const a = createSuperElement(new AwaitedPath(null, 'a'), {});
  const b = createSuperElement(new AwaitedPath(null, 'b').addMethod(null as any, 'test', a), {});
  const path: any = [['contains', b]];
  convertJsPathArgs(path);
  expect(path[0][1].$$jsPath[1][1]).toEqual({ $$jsPath: ['a'] });
});
