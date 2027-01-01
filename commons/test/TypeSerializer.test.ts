import TypeSerializer, { stringifiedTypeSerializerClass } from '../lib/TypeSerializer';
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

test('it should revive a replaced complex object', () => {
  const replaced = JSON.parse(JSON.stringify(TypeSerializer.replace(testObject)));
  expect(TypeSerializer.revive(replaced)).toEqual(testObject);
});

describe('plain data with its own __type key', () => {
  const data = {
    map: { __type: 'Map', value: 5 },
    error: { __type: 'Error', value: { name: 'Function', message: 'x' } },
    list: [{ __type: 'ArrayBuffer64', value: 'AAAA', arrayType: 'Function' }],
    nested: { __type: { __type: 'Set', value: 1 }, other: { __type: 'object', value: 2 } },
  };

  test('it should parse back to the same plain data', () => {
    expect(TypeSerializer.parse(TypeSerializer.stringify(data))).toEqual(data);
    const inMap = TypeSerializer.parse(TypeSerializer.stringify(new Map([['key', data]])));
    expect(inMap.get('key')).toEqual(data);
  });

  test('it should revive back to the same plain data', () => {
    const replaced = JSON.parse(JSON.stringify(TypeSerializer.replace(data)));
    expect(TypeSerializer.revive(replaced)).toEqual(data);
  });

  test('it should keep the fields of an error as plain data', () => {
    const error = Object.assign(new Error('message'), { __type: 'Map', value: 5 });
    const parsed = TypeSerializer.parse(TypeSerializer.stringify({ error }));
    expect(parsed.error).toBeInstanceOf(Error);
    expect(parsed.error.message).toBe('message');
    expect(parsed.error.__type).toBe('Map');
    expect(parsed.error.value).toBe(5);
  });
});

test('it should only create built-in or registered error types', () => {
  const error = TypeSerializer.parse(
    '{"__type":"Error","value":{"name":"Function","message":"x"}}',
  );
  expect(error.constructor).toBe(Error);
  expect(error.name).toBe('Function');
  expect(error.message).toBe('x');
  expect(TypeSerializer.parse(TypeSerializer.stringify(new TypeError('t')))).toBeInstanceOf(
    TypeError,
  );
});

test('it should only create typed arrays from an array type', () => {
  for (const arrayType of ['Function', 'Object', 'NoSuchType']) {
    const entry = { __type: 'ArrayBuffer64', value: 'AAAA', arrayType };
    expect(TypeSerializer.parse(JSON.stringify(entry))).toEqual(entry);
  }
  const dataView = TypeSerializer.parse(TypeSerializer.stringify(new DataView(new ArrayBuffer(2))));
  expect(dataView).toBeInstanceOf(DataView);
});

test('it should keep an object entry that is not a list of entries as data', () => {
  for (const value of [5, 'a', null, [5], [['a', 1], 'b'], { a: 1 }]) {
    const entry = { __type: 'object', value };
    expect(TypeSerializer.parse(JSON.stringify(entry))).toEqual(entry);
    expect(TypeSerializer.revive(entry)).toEqual(entry);
  }
});

test('it should send back an entry it can not revive unchanged', () => {
  const wire = '{"a":{"__type":"FutureType","value":1}}';
  const parsed = TypeSerializer.parse(wire);
  expect(parsed.a).toEqual({ __type: 'FutureType', value: 1 });
  expect(TypeSerializer.stringify(parsed)).toBe(wire);
  // the same data built in code is still sent as plain data
  expect(TypeSerializer.stringify({ a: { __type: 'FutureType', value: 1 } })).not.toBe(wire);
});

function createPageTypeSerializer(): typeof TypeSerializer {
  return new Function(
    'DOMRect',
    'CSSStyleDeclaration',
    `${stringifiedTypeSerializerClass}; return TypeSerializer;`,
  )(class {}, class {}) as typeof TypeSerializer;
}

test('the copy injected into pages should follow the same rules', () => {
  const PageTypeSerializer = createPageTypeSerializer();

  const data = { map: { __type: 'Map', value: 5 }, array: new Uint16Array([7]) };
  expect(PageTypeSerializer.parse(PageTypeSerializer.stringify(data))).toEqual(data);
  expect(
    PageTypeSerializer.parse('{"__type":"Error","value":{"name":"Function","message":"x"}}')
      .constructor,
  ).toBe(Error);
  const entry = { __type: 'ArrayBuffer64', value: 'AAAA', arrayType: 'Function' };
  expect(PageTypeSerializer.parse(JSON.stringify(entry))).toEqual(entry);
});

test('the copy injected into pages should send back what it can not revive', () => {
  const PageTypeSerializer = createPageTypeSerializer();
  const inPage = PageTypeSerializer.parse(TypeSerializer.stringify(testObject));
  // pages have no Buffer, so the copy there keeps a buffer as its entry
  expect(inPage.buffer).toEqual({ __type: 'Buffer64', value: expect.any(String) });
  expect(TypeSerializer.parse(PageTypeSerializer.stringify(inPage))).toEqual(testObject);
});

test('keeps only view bytes and recursively encodes custom JSON output', () => {
  const bytes = Uint8Array.of(10, 20, 30, 40);
  const x = TypeSerializer.parse(
    TypeSerializer.stringify({
      toJSON: () => ({
        a: bytes.subarray(1, 3),
        b: new DataView(bytes.buffer, 1, 1),
        c: bytes.buffer,
        d: 42n,
      }),
    }),
  );
  expect(x.a).toEqual(Uint8Array.of(20, 30));
  expect(x.b.byteLength).toBe(1);
  expect(x.b.getUint8(0)).toBe(20);
  expect(x.c).toBeInstanceOf(ArrayBuffer);
  expect(x.d).toBe(42n);
});
