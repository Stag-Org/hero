import type { ICorePluginMethods, IOnClientCommandMeta } from '../../interfaces/ICorePlugin';

test('a Core plugin can record a command synchronously or return a promise', async () => {
  const events: string[] = [];
  const sync: ICorePluginMethods = {
    onClientCommand(_meta, name: string) {
      events.push(name);
    },
  };
  const asyncHandler: ICorePluginMethods = {
    async onClientCommand(_meta, name: string) {
      return name;
    },
  };
  const meta = {} as IOnClientCommandMeta;
  await expect(Promise.resolve(sync.onClientCommand!(meta, 'seen'))).resolves.toBeUndefined();
  expect(events).toEqual(['seen']);
  await expect(asyncHandler.onClientCommand!(meta, 'result')).resolves.toBe('result');
});
