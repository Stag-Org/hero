import CommandFormatter from '../lib/CommandFormatter';

for (const value of [0, false, '', 3]) {
  test(`display raw ${JSON.stringify(value)}`, () => {
    const resultType =
      typeof value === 'number' ? 'Number' : typeof value === 'string' ? 'String' : 'Boolean';
    expect(
      CommandFormatter.parseResult({ name: 'getJsValue', resultType, result: value } as any).result,
    ).toBe(value);
  });
  test(`display wrapped ${JSON.stringify(value)}`, () => {
    expect(
      CommandFormatter.parseResult({
        name: 'execJsPath',
        args: [['document', 'childElementCount']],
        resultType: 'Object',
        result: { value },
      } as any).result,
    ).toBe(value);
  });
}
test('objects without a value field retain their contents', () => {
  const result = { other: true };
  expect(
    CommandFormatter.parseResult({ name: 'getJsValue', resultType: 'Object', result } as any)
      .result,
  ).toEqual(result);
});

test('displays screenshot bytes and keeps errors visible', () => {
  const format = (result: unknown, resultType: string) =>
    CommandFormatter.parseResult({ name: 'takeScreenshot', result, resultType } as any);
  expect(format(Buffer.from('abc'), 'Buffer').result).toBe('data:image/png;base64,YWJj');
  expect(format(new Error('failed'), 'Error')).toMatchObject({ isError: true, result: 'failed' });
});

test('keeps pointer metadata alongside wrapped values', () => {
  expect(
    CommandFormatter.parseResult({
      name: 'execJsPath',
      args: [['document']],
      resultType: 'Object',
      result: { value: 'text', nodePointer: { id: 9, type: 'Text' } },
    } as any),
  ).toMatchObject({ result: 'text', resultNodeIds: [9] });
});

test('finds the targeted interaction step and tolerates missing arguments', () => {
  const parse = (args: unknown) => CommandFormatter.parseResult({ name: 'interact', args } as any);
  expect(parse(null).resultNodeIds).toBeUndefined();
  expect(
    parse([
      [
        { command: 'move', mousePosition: [1, 2] },
        { command: 'click', mousePosition: [42] },
      ],
    ]).resultNodeIds,
  ).toEqual([42]);
});
