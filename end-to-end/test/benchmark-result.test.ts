import { readMeasurement, formatMeasurement } from '../benchmark/measurement';
const result = { seconds: 0.15, peakMemoryMb: 321 };
test('read the measurement with JSON logging before and after', () => {
  const output = [
    '{"level":"info","event":"start"}',
    formatMeasurement(result),
    '{"event":"done"}',
    '',
  ].join('\r\n');
  expect(readMeasurement(output)).toEqual(result);
});
test('unrelated logs cannot stand in for the measurement', () => {
  expect(() => readMeasurement('{"event":"failed"}\n')).toThrow(/measurement/);
});
test('one measurement without logs', () => {
  expect(readMeasurement(formatMeasurement(result) + '\n')).toEqual(result);
});
test('two measurements must not silently overwrite each other', () => {
  const line = formatMeasurement(result);
  expect(() => readMeasurement(line + '\n' + line)).toThrow(/measurement/);
});
