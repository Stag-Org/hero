"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("@stag-org/commons/lib/SourceMapSupport");
const readline = require("readline");
const AssignmentsClient_1 = require("@double-agent/runner/lib/AssignmentsClient");
const paths_1 = require("../paths");
async function manualProfile() {
    const userId = process.argv[2] ?? 'manual';
    const assignmentsClient = new AssignmentsClient_1.default(userId);
    const assignment = await assignmentsClient.createSingleUserAgentIdAssignment(undefined);
    console.log('You need to navigate to these urls (or use the links to click through):');
    for (const [pluginId, pages] of Object.entries(assignment.pagesByPlugin)) {
        console.log('\n------------- PLUGIN: %s------------', pluginId);
        console.log(pages.map(x => x.url).join('\n'));
    }
    // collect-controller keeps the profiles until they are downloaded
    const dataDir = (0, paths_1.getLocalDataPath)('/3-assignments');
    const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
    await new Promise(resolve => prompt.question(`\n\nPress Enter after the last page to download the files to ${dataDir}/individual/${userId}\n`, () => resolve()));
    prompt.close();
    await assignmentsClient.downloadAll(dataDir);
    console.log('Downloaded to %s', `${dataDir}/individual/${userId}`);
}
manualProfile().catch(console.error);
//# sourceMappingURL=manualProfile.js.map