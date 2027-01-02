import deepDiff from '../lib/deepDiff';

test('a value that is null on one side only is a change', () => {
  const diff = deepDiff(
    { a: null, b: { value: 1 }, c: null, d: [1] },
    { a: { value: 1 }, b: null, c: null, d: null },
  );
  expect(diff.changed).toEqual([
    { path: 'a', lhs: null, rhs: { value: 1 } },
    { path: 'b', lhs: { value: 1 }, rhs: null },
    { path: 'd', lhs: [1], rhs: null },
  ]);
  expect(diff.same).toEqual(['c']);
});
