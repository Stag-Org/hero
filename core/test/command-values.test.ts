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
