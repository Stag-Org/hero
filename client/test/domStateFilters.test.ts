import DomStateHandler from '../lib/DomStateHandler';

async function runFilters(
  filters: { url: string | RegExp }[],
  normalize = false,
  meta: { frameId?: number } = { frameId: 1 },
): Promise<void> {
  let invoke: any;
  const tab = {
    commandQueue: {
      intercept: async (fn: any, run: any) => {
        invoke = fn;
        return run();
      },
    },
    addEventListener: async (_path: any, _name: string, listener: any, options: any) => {
      const results: Record<string, number> = {};
      for (const [id, command] of Object.entries(options.commands) as any) {
        if (normalize) command[2][0].url = new RegExp(command[2][0].url);
        results[id] = Object.keys(results).length + 1;
      }
      expect(Object.keys(results)).toHaveLength(filters.length);
      await listener(results);
    },
  };
  const handler = new DomStateHandler(
    {
      all(assert) {
        filters.forEach((filter, i) => {
          const value: Promise<number> = Promise.resolve(invoke(meta, 'Tab.findResource', filter));
          assert(value, i + 1);
        });
      },
    },
    undefined,
    tab as any,
    [],
  );
  const matched = vi.fn();
  await handler.register(matched);
  expect(matched).toHaveBeenCalledWith(undefined, true);
}

test('regex source and flags distinguish state subscriptions', async () => {
  await runFilters([{ url: /one/ }, { url: /two/ }, { url: /two/i }]);
});

test('normalization in an in-process listener leaves the assertion filter intact', async () => {
  const filter = { url: 'one' };
  await runFilters([filter], true);
  expect(filter.url).toBe('one');
});

test('a tab resource command without a frame id matches its recorded result', async () => {
  await runFilters([{ url: 'tab-resource' }], false, {});
});
