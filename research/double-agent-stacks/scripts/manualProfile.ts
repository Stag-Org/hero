import '@stag-org/commons/lib/SourceMapSupport';
import * as readline from 'readline';
import AssignmentsClient from '@double-agent/runner/lib/AssignmentsClient';
import { getLocalDataPath } from '../paths';

async function manualProfile(): Promise<void> {
  const userId = process.argv[2] ?? 'manual';
  const assignmentsClient = new AssignmentsClient(userId);
  const assignment = await assignmentsClient.createSingleUserAgentIdAssignment(undefined);
  console.log('You need to navigate to these urls (or use the links to click through):');
  for (const [pluginId, pages] of Object.entries(assignment.pagesByPlugin)) {
    console.log('\n------------- PLUGIN: %s------------', pluginId);
    console.log(pages.map(x => x.url).join('\n'));
  }

  // collect-controller keeps the profiles until they are downloaded
  const dataDir = getLocalDataPath('/3-assignments');
  const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
  await new Promise<void>(resolve =>
    prompt.question(
      `\n\nPress Enter after the last page to download the files to ${dataDir}/individual/${userId}\n`,
      () => resolve(),
    ),
  );
  prompt.close();
  await assignmentsClient.downloadAll(dataDir);
  console.log('Downloaded to %s', `${dataDir}/individual/${userId}`);
}

manualProfile().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
