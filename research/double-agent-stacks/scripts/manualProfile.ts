import '@stag-org/commons/lib/SourceMapSupport';
import * as readline from 'readline';
import AssignmentsClient from '@double-agent/runner/lib/AssignmentsClient';
import { getLocalDataPath } from '../paths';

export async function manualProfile(
  userId = process.argv[2] ?? 'manual',
  assignmentsClient = new AssignmentsClient(userId),
  promptForDownload = askForDownload,
): Promise<void> {
  const assignment = await assignmentsClient.createSingleUserAgentIdAssignment(undefined);
  console.log('You need to navigate to these urls (or use the links to click through):');
  for (const [pluginId, pages] of Object.entries(assignment.pagesByPlugin)) {
    console.log('\n------------- PLUGIN: %s------------', pluginId);
    console.log(pages.map(x => x.url).join('\n'));
  }

  // collect-controller keeps the profiles until they are downloaded
  const dataDir = getLocalDataPath('/3-assignments');
  try {
    await promptForDownload(
      `\n\nPress Enter after the last page to download the files to ${dataDir}/individual/${userId}\n`,
    );
    await assignmentsClient.downloadAll(dataDir);
    console.log('Downloaded to %s', `${dataDir}/individual/${userId}`);
  } catch (error) {
    // Keep the files available for a retry without leaving the listeners open.
    await assignmentsClient.release(assignment).catch(releaseError => console.error(releaseError));
    throw error;
  }
  await assignmentsClient.finish();
}

async function askForDownload(message: string): Promise<void> {
  const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    await new Promise<void>((resolve, reject) => {
      prompt.once('close', () => reject(new Error('Input ended before download')));
      prompt.question(message, () => resolve());
    });
  } finally {
    prompt.close();
  }
}

if (require.main === module)
  manualProfile().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
