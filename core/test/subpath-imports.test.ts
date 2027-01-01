import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

for (const subpath of [
  'lib/CommandFormatter',
  'dbs/SessionDb',
  'models/CommandsTable',
  'interfaces/ICommandWithResult',
  'connections/ConnectionToHeroClient',
]) {
  test(`native import of ${subpath} resolves the same module as require`, () => {
    const code = `
 import { createRequire } from 'node:module';
 import { strictEqual } from 'node:assert';
 const name='@stag-org/hero-core/${subpath}';
 const mod=await import(name);
 strictEqual(mod.default,createRequire(import.meta.url)(name));`;
    execFileSync(process.execPath, ['--input-type=module', '-e', code], {
      cwd: resolve(__dirname, '..'),
      stdio: 'pipe',
    });
  });
}
