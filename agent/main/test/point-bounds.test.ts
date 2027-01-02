import { createPointInRect } from '../lib/rectUtils';
afterEach(() => vi.restoreAllMocks());
test.each([
  [-40, 5, 100, 10, 0.5, 0, 10],
  [3, -40, 10, 100, 0.75, 8, 0],
  [799.8, 599.8, 0, 0, 0, 799, 599],
  [800, 600, 0, 0, 0, 799, 599],
  [13, 12, 10, 10, 0, 20, 17],
])(
  'round before clamping a rect beginning at (%s,%s)',
  (x, y, width, height, angle, expectedX, expectedY) => {
    vi.spyOn(Math, 'random').mockReturnValueOnce(angle).mockReturnValueOnce(0.9999);
    const pt = createPointInRect(
      { x, y, width, height },
      { constrainToViewport: { width: 800, height: 600 } },
    );
    expect(pt).toEqual({ x: expectedX, y: expectedY });
  },
);
test('an unconstrained point keeps document coordinates', () => {
  expect(createPointInRect({ x: -4, y: 800, width: 0, height: 0 })).toEqual({ x: -4, y: 800 });
});
