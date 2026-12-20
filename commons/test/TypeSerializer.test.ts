import TypeSerializer from '../lib/TypeSerializer';
import getTestObject from './helpers/getTestObject';

let testObject: any;
beforeAll(() => {
  testObject = getTestObject();
});

test('it should be able to serialize a complex object in nodejs', () => {
  const result = TypeSerializer.stringify(testObject);
  expect(typeof result).toBe('string');
  const decoded = TypeSerializer.parse(result);
  expect(decoded).toEqual(testObject);
});

test('revive keeps arrays, Maps and Sets (#209)', () => {
  const value = {
    list: [1, 2, { three: 3 }],
    map: new Map<any, any>([
      ['a', 1],
      ['b', [2, 3]],
      ['when', new Date('2026-12-20T00:00:00Z')],
    ]),
    set: new Set([1, 'two', 3n]),
    nested: [new Map([['x', new Set([1])]])],
  };
  const revived = TypeSerializer.revive(TypeSerializer.replace(value));
  expect(Array.isArray(revived.list)).toBe(true);
  expect(revived).toEqual(value);
  expect(revived.map).toBeInstanceOf(Map);
  expect(revived.map.get('when')).toBeInstanceOf(Date);
  expect(revived.set).toBeInstanceOf(Set);
  expect(revived.set.has(3n)).toBe(true);
  expect(revived.nested[0].get('x')).toBeInstanceOf(Set);
  expect(TypeSerializer.revive(TypeSerializer.replace([1, 2]))).toEqual([1, 2]);
  expect(TypeSerializer.revive(JSON.parse(TypeSerializer.stringify(testObject)))).toEqual(
    testObject,
  );
});
