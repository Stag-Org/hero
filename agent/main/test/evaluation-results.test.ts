import Frame from '../lib/Frame';

function fixture(response: unknown) {
  const dispose = vi.fn();
  const frame: any = {
    devtoolsSession: { send: async () => response, disposeRemoteObject: dispose },
    runPendingNewDocumentScripts: async () => {},
  };
  frame.page = { mainFrame: frame };
  return {
    dispose,
    evaluate: (node: boolean) =>
      node
        ? Frame.prototype.evaluateOnNode.call(frame, 'input', '0')
        : Frame.prototype.evaluate.call(frame, '0'),
  };
}

for (const node of [false, true]) {
  test.each([
    ['NaN', NaN],
    ['Infinity', Infinity],
    ['-Infinity', -Infinity],
    ['-0', -0],
    ['9007199254740993n', 9007199254740993n],
  ] as const)('returns %s by value (node ' + node + ')', async (unserializableValue, expected) => {
    const { evaluate } = fixture({ result: { type: typeof expected, unserializableValue } });
    await expect(evaluate(node)).resolves.toBe(expected);
  });
  test('preserves ordinary null results (node ' + node + ')', async () => {
    const { evaluate } = fixture({ result: { type: 'object', value: null, description: 'null' } });
    await expect(evaluate(node)).resolves.toBeNull();
  });
  test.each(['same', 'distinct'])(
    'releases %s thrown and result handles once (node ' + node + ')',
    async kind => {
      const result = { type: 'object', objectId: 'one', description: 'failed' };
      const exception = { ...result, objectId: kind === 'same' ? 'one' : 'two' };
      const { dispose, evaluate } = fixture({
        result,
        exceptionDetails: { text: 'thrown', exception },
      });
      await expect(evaluate(node)).rejects.toThrow('thrown');
      expect(dispose.mock.calls.map(([value]) => value.objectId).sort()).toEqual(
        kind === 'same' ? ['one'] : ['one', 'two'],
      );
    },
  );
}
