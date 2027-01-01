import '@stag-org/commons/lib/SourceMapSupport';
import analyzeAssignmentResults from '@double-agent/runner/lib/analyzeAssignmentResults';
import * as Fs from 'fs';
import * as Path from 'path';
import replaceDirWhenValid, {
  assertJsonFilesParse,
} from '@double-agent/config/lib/replaceDirWhenValid';
import { getExternalDataPath } from '../paths';

const assignmentsDataDir = getExternalDataPath(`/3-assignments`);
const resultsDir = getExternalDataPath(`/4-assignment-results`);

replaceDirWhenValid(
  resultsDir,
  async stage => {
    for (const entry of Fs.readdirSync(stage))
      Fs.rmSync(Path.join(stage, entry), { recursive: true, force: true });
    await analyzeAssignmentResults(assignmentsDataDir, stage);
  },
  stage => {
    if (!Fs.existsSync(Path.join(stage, 'testResults.json')))
      throw new Error('Missing test results');
    assertJsonFilesParse(stage);
  },
).catch(error => {
  console.error(error);
  process.exit(1);
});
