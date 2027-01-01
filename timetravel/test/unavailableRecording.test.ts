import DomStateGenerator from '../lib/DomStateGenerator';

test('missing imported recordings do not count as empty assertion sets', async () => {
  const sessionRegistry = {
    retain: async () => {
      throw new Error('unavailable');
    },
  };
  const generator = new DomStateGenerator('test', { sessionRegistry } as any);
  await generator.import({
    id: 'test',
    minValidAssertions: 1,
    assertions: [[1, 'url', [], '===', 'about:blank']],
    sessions: [{ sessionId: 'absent', dbLocation: '', tabId: 1, loadingRange: [0, 1] }],
  });
  await generator.evaluate();
  expect(generator.export().assertions).toEqual([[1, 'url', [], '===', 'about:blank']]);
  await generator.close();
});

test('retains a custom recording by path and releases each reference exactly once', async () => {
  const db = { frames: { mainFrameIds: () => new Set([1]) } };
  const sessionRegistry = { retain: vi.fn().mockResolvedValue(db), release: vi.fn() };
  const gen = new DomStateGenerator('state', {
    sessionRegistry,
    resolveSessionDbDirectory: () => '/tmp/recordings',
  } as any);
  await gen.import({
    id: 'state',
    assertions: [],
    minValidAssertions: 0,
    sessions: [
      {
        sessionId: 'sample-recording',
        dbLocation: '/tmp/recordings',
        tabId: 1,
        loadingRange: [1, 2],
      },
    ],
  });
  expect(sessionRegistry.retain.mock.calls[0][1]).toMatch(/recordings[\\/]sample-recording\.db$/);
  await gen.close();
  await gen.close();
  expect(sessionRegistry.release).toHaveBeenCalledExactlyOnceWith(db);
});
