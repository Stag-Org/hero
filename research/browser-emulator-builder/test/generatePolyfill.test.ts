import generatePolyfill from '../lib/generatePolyfill';

const own = { _$type: 'string', _$flags: 'c', _$value: 'own' };

test('symbol properties keep their key and their parent', () => {
  const tag = (value: string): object => ({ ...own, _$value: value });
  const polyfill = generatePolyfill(
    {
      window: {
        X: {
          prototype: {
            size: own,
            'Symbol(Symbol.toStringTag)': tag('X'),
            'Symbol(Symbol.asyncIterator)': own,
          },
        },
      },
    },
    {
      window: {
        X: {
          prototype: {
            size: own,
            'Symbol(Symbol.toStringTag)': tag('XX'),
            'Symbol(Symbol.iterator)': own,
          },
        },
      },
    },
  );
  const path = 'window.X.prototype';
  expect(polyfill.add).toEqual([
    {
      path,
      propertyName: 'Symbol(Symbol.asyncIterator)',
      prevProperty: 'Symbol(Symbol.toStringTag)',
      property: own,
    },
  ]);
  expect(polyfill.remove).toEqual([{ path, propertyName: 'Symbol(Symbol.iterator)' }]);
  expect(polyfill.modify).toEqual([
    { path: `${path}.Symbol(Symbol.toStringTag)`, propertyName: '_$value', property: 'X' },
  ]);
});

test('only members a page can reach are added', () => {
  const polyfill = generatePolyfill(
    {
      window: {
        X: {
          prototype: { size: own, extra: own },
          'new()': { _$protos: ['X.prototype', 'Base.prototype'], size: own, extra: own },
        },
      },
    },
    {
      window: {
        X: { prototype: { size: own }, 'new()': { _$protos: ['X.prototype'], size: own } },
      },
    },
  );
  expect(polyfill.add.map(x => `${x.path}.${x.propertyName}`)).toEqual([
    'window.X.prototype.extra',
  ]);
});
