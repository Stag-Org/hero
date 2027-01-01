import {
  getKeyboardKey,
  KeyboardKey,
} from '../../../specification/agent/interact/IKeyboardLayoutUS';
test('the vertical bar survives a key-code round trip independently of I', () => {
  expect(getKeyboardKey(KeyboardKey['|'])).toBe('|');
  expect(KeyboardKey.I).toBe(220);
  expect(getKeyboardKey(KeyboardKey.I)).toBe('I');
});
test('every keyboard constant has an unambiguous reverse mapping', () => {
  const keys = Object.entries(KeyboardKey);
  const missed = keys.filter(([key, code]) => getKeyboardKey(code) !== key);
  expect(missed).toEqual([]);
});
