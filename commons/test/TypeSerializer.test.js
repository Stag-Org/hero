"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const TypeSerializer_1 = require("../lib/TypeSerializer");
const getTestObject_1 = require("./helpers/getTestObject");
let testObject;
beforeAll(() => {
    testObject = (0, getTestObject_1.default)();
});
test('it should be able to serialize a complex object in nodejs', () => {
    const result = TypeSerializer_1.default.stringify(testObject);
    expect(typeof result).toBe('string');
    const decoded = TypeSerializer_1.default.parse(result);
    expect(decoded).toEqual(testObject);
});
test('revive keeps arrays, Maps and Sets (#209)', () => {
    const value = {
        list: [1, 2, { three: 3 }],
        map: new Map([
            ['a', 1],
            ['b', [2, 3]],
            ['when', new Date('2026-12-20T00:00:00Z')],
        ]),
        set: new Set([1, 'two', 3n]),
        nested: [new Map([['x', new Set([1])]])],
    };
    const revived = TypeSerializer_1.default.revive(TypeSerializer_1.default.replace(value));
    expect(Array.isArray(revived.list)).toBe(true);
    expect(revived).toEqual(value);
    expect(revived.map).toBeInstanceOf(Map);
    expect(revived.map.get('when')).toBeInstanceOf(Date);
    expect(revived.set).toBeInstanceOf(Set);
    expect(revived.set.has(3n)).toBe(true);
    expect(revived.nested[0].get('x')).toBeInstanceOf(Set);
    expect(TypeSerializer_1.default.revive(TypeSerializer_1.default.replace([1, 2]))).toEqual([1, 2]);
    expect(TypeSerializer_1.default.revive(JSON.parse(TypeSerializer_1.default.stringify(testObject)))).toEqual(testObject);
});
//# sourceMappingURL=TypeSerializer.test.js.map