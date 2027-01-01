import * as Fs from 'node:fs';
import * as Os from 'node:os';
import * as Path from 'node:path';
import { applyEnvironmentVariables, loadEnv, parseEnvBigint } from '../lib/envUtils';

const argv = process.argv;
const key = 'HERO_ENV_TEST_EXPLICIT';
let dir: string;
beforeEach(() => {
  dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'hero-env-'));
  vi.stubEnv(key, undefined);
});
afterEach(() => {
  process.argv = argv;
  vi.unstubAllEnvs();
  Fs.rmSync(dir, { recursive: true, force: true });
});
test.each([['--env'], ['--env', '.'], ['--environment', '.']])(
  'ignores a host flag without a file %s',
  (...args) => {
    process.argv = [...argv.slice(0, 2), ...args];
    expect(() => loadEnv(dir)).not.toThrow();
  },
);
test('explicit file wins over defaults and local files but respects existing values', () => {
  const file = Path.join(dir, 'custom.env');
  Fs.writeFileSync(file, key + '=explicit\n');
  Fs.writeFileSync(Path.join(dir, '.env.defaults'), key + '=default\n');
  Fs.writeFileSync(Path.join(dir, '.env'), key + '=local\n');
  process.argv = [...argv.slice(0, 2), '--env=' + file];
  loadEnv(dir);
  expect(process.env[key]).toBe('explicit');
  process.env[key] = 'inherited';
  loadEnv(dir);
  expect(process.env[key]).toBe('inherited');
});
test('only double quotes expand newline escapes', () => {
  const file = Path.join(dir, 'values.env');
  Fs.writeFileSync(file, 'PATH_LITERAL=\'C:\\new\\results\'\nDOUBLE="one\\ntwo"\n');
  const env: Record<string, string> = {};
  applyEnvironmentVariables(file, env);
  expect(env).toEqual({ PATH_LITERAL: 'C:\\new\\results', DOUBLE: 'one\ntwo' });
});
test('parse bigint exponents without floating point or splitting hex digits', () => {
  expect(parseEnvBigint('2e3')).toBe(2000n);
  expect(parseEnvBigint('5E+28')).toBe(5n * 10n ** 28n);
  expect(parseEnvBigint('0xfe')).toBe(254n);
  expect(parseEnvBigint('-1.2e2')).toBe(-120n);
  expect(parseEnvBigint('30e-1')).toBe(3n);
  expect(() => parseEnvBigint('3e-1')).toThrow();
  expect(parseEnvBigint(undefined)).toBeNull();
});
