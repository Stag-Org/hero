import '@stag-org/commons/lib/SourceMapSupport';
import * as Fs from 'fs';
import * as Path from 'path';
import Config from '../index';

import replaceDirWhenValid, { assertJsonFilesParse } from '../lib/replaceDirWhenValid';

export default async function updatePathPatterns(
  source = Path.join(Config.profilesDataDir, 'dom-bridges/path-patterns'),
  destination = Path.join(Config.dataDir, 'path-patterns'),
  compiled = Path.resolve(__dirname, '../data/path-patterns'),
): Promise<void> {
  if (!Fs.existsSync(source)) return;
  const inputs = Fs.readdirSync(source, { withFileTypes: true }).filter(
    x => x.isFile() && x.name.endsWith('.json'),
  );
  const keys = ['added', 'removed', 'changed', 'changedOrder', 'extraAdded', 'extraChanged'];
  const updates = inputs.map(({ name }) => {
    const data = Fs.readFileSync(Path.join(source, name), 'utf8');
    const patterns = JSON.parse(data);
    if (
      !keys.every(
        key =>
          Array.isArray(patterns?.[key]) &&
          patterns[key].every((value: unknown) => typeof value === 'string'),
      )
    ) {
      throw new Error('Invalid pattern data in ' + name);
    }
    return { name, data };
  });
  // The standalone build adjusts Config.dataDir to the source tree. Its JSON
  // imports resolve beside the compiled script, so update both copies now.
  for (const target of new Set([Path.resolve(destination), Path.resolve(compiled)])) {
    await replaceDirWhenValid(
      target,
      stage => {
        for (const { name, data } of updates) Fs.writeFileSync(Path.join(stage, name), data);
      },
      assertJsonFilesParse,
    );
  }
}
