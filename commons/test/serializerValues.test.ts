import TypeSerializer from '../lib/TypeSerializer';

const roundTrip = (value: unknown) => TypeSerializer.parse(TypeSerializer.stringify(value));

test('undefined keys and values remain distinct from null in maps and sets', () => {
  const map = new Map<unknown, string>([
    [undefined, 'missing'],
    [null, 'empty'],
  ]);
  const set = new Set([undefined, null]);
  expect(roundTrip(map)).toEqual(map);
  expect(roundTrip(set)).toEqual(set);
});
test('an explicit undefined argument triggers a default without shifting slots', () => {
  const args = roundTrip([undefined, null, { __type: 'Undefined' }]);
  expect(args).toStrictEqual([undefined, null, { __type: 'Undefined' }]);
  expect(((first = 'default') => first)(args[0])).toBe('default');
  expect(TypeSerializer.revive(TypeSerializer.replace([undefined, null]))).toStrictEqual([
    undefined,
    null,
  ]);
});
test('invalid dates round trip alongside ordinary dates', () => {
  const [invalid, epoch] = roundTrip([new Date(NaN), new Date(0)]);
  expect(invalid).toBeInstanceOf(Date);
  expect(invalid.getTime()).toBeNaN();
  expect(epoch.getTime()).toBe(0);
});
test('error-shaped data stays data while an Error retains its type', () => {
  const record = { name: 'ValidationError', stack: 'reported', message: 'invalid', count: 2 };
  const [parsed, error] = roundTrip([record, new TypeError('test')]);
  expect(parsed).not.toBeInstanceOf(Error);
  expect(parsed).toStrictEqual(record);
  expect(error).toBeInstanceOf(TypeError);
});
test('only requested root properties are ignored', () => {
  const value = { id: 1, item: { id: 5 }, items: [{ id: 6 }] };
  const json = TypeSerializer.stringify(value, { ignoreProperties: ['id'], sortKeys: true });
  expect(TypeSerializer.parse(json)).toEqual({ item: { id: 5 }, items: [{ id: 6 }] });
});
