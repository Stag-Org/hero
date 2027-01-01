import * as Path from 'path';
import * as Fs from 'fs';
test('the worker inherits the storage allocated by global setup', () => {
  const dir = process.env.HERO_TEST_ROOT!;
  expect(Path.basename(dir)).toMatch(/^hero-test-/);
  expect(process.env.ULX_DATA_DIR).toBe(dir);
  expect(process.env.ULX_NETWORK_DIR).toBe(dir);
  expect(Fs.statSync(dir).isDirectory()).toBe(true);
});
