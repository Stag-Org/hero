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
