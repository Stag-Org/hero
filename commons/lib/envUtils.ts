import * as Fs from 'fs';
import * as Os from 'os';
import * as Path from 'path';
import { getDataDirectory } from './dirUtils';

/**
 * Will load env files with this precedence (.env.defaults, .env.<NODE_ENV>, .env)
 */
export function loadEnv(baseDir: string, overwriteSetValues = false): void {
  if (baseDir.endsWith('dist')) baseDir = Path.resolve(baseDir, '..');
  const envName = process.env.NODE_ENV?.toLowerCase() ?? 'development';
  const env: Record<string, string> = {};
  for (const envFile of ['.env.defaults', `.env.${envName}`, '.env']) {
    const path = Path.join(baseDir, envFile);
    if (!Fs.existsSync(path)) continue;
    applyEnvironmentVariables(path, env);
  }
  const argIndex = process.argv.findIndex(x => x === '--env' || x.startsWith('--env='));
  if (argIndex >= 0) {
    const arg = process.argv[argIndex];
    const file = arg === '--env' ? process.argv[argIndex + 1] : arg.slice('--env='.length);
    if (file && !file.startsWith('--')) {
      const path = Path.resolve(file);
      if (Fs.statSync(path, { throwIfNoEntry: false })?.isFile()) {
        applyEnvironmentVariables(path, env);
      }
    }
  }
  // don't overwrite already set variables
  for (const [key, value] of Object.entries(env)) {
    if (process.env[key] && !overwriteSetValues) continue;
    if (!value) continue;
    process.env[key] = value;
  }
}

// NOTE: imported from dotenv
export function applyEnvironmentVariables(path: string, env: Record<string, string>): void {
  let lines = Fs.readFileSync(path, 'utf8');
  // Convert line breaks to same format
  lines = lines.replace(/\r\n?/gm, '\n');

  const LineRegex =
    /(?:^|^)\s*(?:export\s+)?([\w.-]+)(?:\s*=\s*?|:\s+?)(\s*'(?:\\'|[^'])*'|\s*"(?:\\"|[^"])*"|\s*`(?:\\`|[^`])*`|[^#\r\n]+)?\s*(?:#.*)?(?:$|$)/gm;

  let match: RegExpExecArray | null;
  while ((match = LineRegex.exec(lines))) {
    if (!match) continue;
    let [, key, value] = match;

    value = (value ?? '').trim();

    const StripSurroundingQuotesRegex = /^(['"`])([\s\S]*)\1$/gm;
    const isDoubleQuoted = value.startsWith('"') && value.endsWith('"');

    value = value.replace(StripSurroundingQuotesRegex, '$2');

    if (isDoubleQuoted) {
      // Expand newlines if double quoted
      value = value.replace(/\\n/g, '\n').replace(/\\r/g, '\r');
    }

    if (value === '') {
      delete env[key];
    } else {
      env[key] = value;
    }
  }
}

export function parseEnvList(envvar: string | undefined): string[] {
  if (!envvar) return [];
  return envvar.split(',').map(x => x.trim());
}

export function parseEnvInt(envvar: string | undefined): number | null {
  if (!envvar) return null;
  return parseInt(envvar, 10);
}

export function parseEnvPath(envvar: string | undefined, relativeTo?: string): string | undefined {
  if (!envvar) return undefined;
  if (envvar?.startsWith('~')) envvar = Path.join(Os.homedir(), envvar.slice(1));
  if (envvar?.startsWith('<DATA>')) envvar = envvar.replace('<DATA>', getDataDirectory());
  if (envvar?.startsWith('<TMP>')) envvar = envvar.replace('<TMP>', Os.tmpdir());
  if (Path.isAbsolute(envvar)) return envvar;
  return Path.resolve(relativeTo ?? process.cwd(), envvar);
}

export function parseEnvBool(envvar: string | null | undefined): boolean | undefined {
  if (envvar === null || envvar === undefined) return undefined;
  if (envvar === '1' || envvar?.toLowerCase() === 'true' || envvar?.toLowerCase() === 'yes')
    return true;
  if (envvar === '0' || envvar?.toLowerCase() === 'false' || envvar?.toLowerCase() === 'no') {
    return false;
  }
}

export function parseEnvBigint(envvar: string | undefined): bigint | null {
  if (!envvar) return null;
  const match = /^([+-]?\d+)(?:\.(\d+))?[eE]([+-]?\d+)$/.exec(envvar.trim());
  if (match) {
    const [, whole, fraction = '', exponent] = match;
    const coefficient = BigInt(whole + fraction);
    if (coefficient === 0n) return 0n;
    const scale = BigInt(exponent) - BigInt(fraction.length);
    if (scale >= 0n) return coefficient * 10n ** scale;
    if (-scale > BigInt(whole.length + fraction.length))
      throw new RangeError('Expected an integer');
    const divisor = 10n ** -scale;
    if (coefficient % divisor !== 0n) throw new RangeError('Expected an integer');
    return coefficient / divisor;
  }
  return BigInt(envvar);
}
