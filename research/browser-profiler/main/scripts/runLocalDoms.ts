import '@stag-org/commons/lib/SourceMapSupport';
import '../env'; // load our env before DA
import '@double-agent/config/load';
import { execFileSync, spawnSync } from 'child_process';
import { existsSync, promises as Fs } from 'fs';
import * as Path from 'path';
import runDomPage from '../lib/runDomPage';
import getAllPlugins from '@double-agent/collect/lib/getAllPlugins';
import { existsAsync } from '@stag-org/commons/lib/fileUtils';
import AssignmentsClient, { IAssignment } from '@double-agent/runner/lib/AssignmentsClient';
import saveAssignmentToProfileDir from '@double-agent/runner/lib/saveAssignmentToProfileDir';
import Config, { createUserAgentIdFromIds } from '@double-agent/config';
import getLocalOperatingSystemMeta from '@stag-org/real-user-agents/lib/getLocalOperatingSystemMeta';
import BrowserProfiler from '../index';
import {
  buildChromeDocker,
  getDockerHost,
  startDockerAndLoadUrl,
  stopDocker,
} from '../lib/local-tooling/DockerUtils';
import {
  getChromeDownloadUrlForLinux,
  getChromeExecutablePath,
  installChrome,
  startChromeAndLoadUrl,
  stopChrome,
} from '../lib/local-tooling/ChromeUtils';
import {
  startSafariAndLoadUrl,
  startWebKitAndLoadUrl,
  stopSafari,
  stopWebkit,
} from '../lib/local-tooling/SafariUtils';
import getStableChromeVersions, { requireBrowserMatch } from '../lib/getStableChromeVersions';

process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

const defaultShouldRunDockers = Boolean(JSON.parse(process.env.RUN_DOCKERS ?? 'false'));
const defaultShouldRunLocal = Boolean(JSON.parse(process.env.RUN_LOCAL ?? 'true'));
// Only these dumps of a local Chrome, e.g. headless-devtools (empty = headless and headed, with and without devtools)
const localFeatures = (process.env.LOCAL_DOM_FEATURES ?? '').split(',').filter(Boolean);
const defaultShouldCommit = Boolean(JSON.parse(process.env.COMMIT ?? 'false'));

const baseDomsDir = Path.resolve(BrowserProfiler.profiledDoms, 'local');
import { randomUUID } from 'crypto';
export default async function runLocalDoms(
  shouldRunDockers = defaultShouldRunDockers,
  shouldRunLocal = defaultShouldRunLocal,
  shouldCommit = defaultShouldCommit,
): Promise<void> {
  const browserEngineOptions = requireBrowserMatch(
    await getStableChromeVersions(15),
    process.env.BROWSER_ID,
  );

  for (const browserEngineOption of browserEngineOptions) {
    const major = String(browserEngineOption.major);
    if (shouldRunDockers) {
      const latestLinux = browserEngineOption.versions.find(x => x.linux);
      const fullVersion = latestLinux?.fullVersion;
      if (fullVersion) {
        await runDockerChromes(fullVersion, major, 1);
        await runDockerChromes(fullVersion, major, 2);
      }
    }
    if (shouldRunLocal) {
      const latest = browserEngineOption.versions.find(x =>
        process.platform === 'darwin'
          ? x.mac
          : process.platform === 'linux'
            ? x.linux
            : process.platform === 'win32' && x.win,
      );
      if (!latest) {
        console.log('Skipping unavailable platform build', process.platform, major);
        continue;
      }
      const fullVersion = latest.fullVersion;
      await runLocalChromes(fullVersion, major, 1);
      await runLocalChromes(fullVersion, major, 2);
    }
  }

  if (shouldCommit) {
    const cwd = BrowserProfiler.dataDir;
    const path = Path.relative(cwd, baseDomsDir);
    if (!existsSync(baseDomsDir)) return;
    execFileSync('git', ['add', '--', path], { cwd });
    const diff = spawnSync('git', ['diff', '--cached', '--quiet', '--', path], { cwd });
    if (diff.status === 0) return;
    if (diff.status !== 1) throw diff.error ?? new Error('Cannot inspect staged local profiles');
    execFileSync('git', ['commit', '-m', 'chore(local-doms): generate profiles', '--', path], {
      cwd,
    });
    execFileSync('git', ['push'], { cwd });
  }
}

// HELPERS

async function runDockerChromes(
  fullVersion: string,
  majorVersion: string,
  i: number,
): Promise<void> {
  const engineName = 'chrome';
  const browserId = createBrowserId(engineName, majorVersion);
  const todoList: { automationType: string; headType: string; folderName: string }[] = [];
  for (const automationType of ['devtools', 'nodevtools']) {
    const headType = 'headless';
    const folderName = createFolderName('linux', browserId, headType, automationType);
    const exists = await localDomsExist(`${baseDomsDir}/${folderName}`, i);
    if (exists) {
      console.log('Found %s (Docker)... SKIPPING', folderName);
    } else {
      todoList.push({ automationType, folderName, headType });
    }
  }
  if (!todoList.length) return;

  console.log('Running Chrome %s on Docker', majorVersion);
  const dockerHost = getDockerHost();
  const dockerChromeUrl = await getChromeDownloadUrlForLinux(fullVersion);
  const dockerName = buildChromeDocker(majorVersion, dockerChromeUrl, fullVersion);
  const userAgentId = createUserAgentIdFromIds('linux', browserId);

  for (const { automationType, folderName, headType } of todoList) {
    const tag = createTagName(engineName, majorVersion, headType, automationType, i);
    console.log('------------------------------');
    console.log('Running %s (Local)', folderName);

    const assignment = await createAssignment(tag, userAgentId);
    const urls = extractDomAssignmentUrl(assignment);

    for (const url of urls) {
      await runDomPage(
        url,
        () =>
          startDockerAndLoadUrl(
            dockerName,
            dockerHost,
            url,
            automationType,
            Config.runner.assignmentsHost?.includes('//localhost'),
            Number(majorVersion),
          ),
        () => stopDocker(dockerName),
      );
      await new Promise(resolve => setTimeout(resolve, 5e3));
    }

    await saveDomAssignmentOutput(
      userAgentId,
      assignment,
      engineName,
      headType + '-' + automationType,
      i,
    );
  }
}

export async function localDomsExist(folder: string, i: number): Promise<boolean> {
  if (!(await existsAsync(folder))) return false;
  // Every dump: an interrupted run leaves some of them, and one from before DoubleAgent dumped workers has only the
  // window's (#271)
  const dumps = (await Fs.readdir(folder)).filter(
    x => x.startsWith('browser-dom-environment--') && x.endsWith(`--${i}.json.gz`),
  );
  const plugin = getAllPlugins().find(x => x.id === 'browser-dom-environment');
  return dumps.length >= plugin.outputFiles;
}

async function runLocalChromes(
  fullVersion: string,
  majorVersion: string,
  i: number,
): Promise<void> {
  const engineName = 'chrome';
  const browserId = createBrowserId(engineName, majorVersion);
  const osId = getLocalOsId();
  const userAgentId = createUserAgentIdFromIds(osId, browserId);
  const todoList: { automationType: string; headType: string; folderName: string }[] = [];
  for (const headType of ['headless', 'headed']) {
    for (const automationType of ['devtools', 'nodevtools']) {
      if (localFeatures.length && !localFeatures.includes(`${headType}-${automationType}`))
        continue;
      const folderName = createFolderName(osId, browserId, headType, automationType);
      const exists = await localDomsExist(`${baseDomsDir}/${folderName}`, i);
      if (exists) {
        console.log('Found %s (Local)... SKIPPING', folderName);
      } else {
        todoList.push({ automationType, folderName, headType });
      }
    }
  }
  if (!todoList.length) return;

  await installChrome(fullVersion);
  const executablePath = getChromeExecutablePath(fullVersion);
  console.log('USING ', executablePath);

  for (const { headType, automationType, folderName } of todoList) {
    const tag = createTagName(engineName, majorVersion, headType, automationType, i);
    console.log('Running %s (Local)', folderName);

    const assignment = await createAssignment(tag, userAgentId);
    const urls = extractDomAssignmentUrl(assignment);
    for (const url of urls) {
      await runDomPage(
        url,
        () =>
          startChromeAndLoadUrl(
            executablePath,
            url,
            headType,
            automationType,
            Number(majorVersion),
          ),
        stopChrome,
      );
    }

    await saveDomAssignmentOutput(
      userAgentId,
      assignment,
      engineName,
      headType + '-' + automationType,
      i,
    );
  }
}

function createTagName(
  engine: string,
  majorVersion: string,
  headType: string,
  automationType: string,
  i: number,
): string {
  return [engine, majorVersion, headType, automationType, i].join('-');
}

function createBrowserId(engine: string, majorVersion: string): string {
  return `${engine}-${majorVersion}-0`;
}

function createFolderName(
  osId: string,
  browserId: string,
  headType: string,
  automationType: string,
): string {
  return `${osId}--${browserId}--${headType}-${automationType}`;
}

export function getLocalOsId(): string {
  const osMeta = getLocalOperatingSystemMeta();
  // Linux has no version
  return [osMeta.name, osMeta.version].filter(Boolean).join('-');
}

// biome-ignore lint/correctness/noUnusedVariables: kept for its side effect or signature
async function runLocalSafaris(majorVersion: string, i: number): Promise<void> {
  const browserId = createBrowserId('safari', majorVersion);
  const osId = getLocalOsId();
  const userAgentId = createUserAgentIdFromIds(osId, browserId);
  for (const engine of ['safari', 'webkit']) {
    const tag = `${engine}--headed--${i}`;
    const assignment = await createAssignment(tag, userAgentId);

    const urls = extractDomAssignmentUrl(assignment);
    for (const url of urls) {
      await runDomPage(
        url,
        () => (engine === 'safari' ? startSafariAndLoadUrl(url) : startWebKitAndLoadUrl(url)),
        engine === 'safari' ? stopSafari : stopWebkit,
      );
    }

    await saveDomAssignmentOutput(userAgentId, assignment, engine, 'headed', i);
  }
}

async function createAssignment(tag: string, userAgentId: string): Promise<IAssignment> {
  return await new AssignmentsClient(
    [userAgentId, tag, randomUUID()].join('-'),
  ).createSingleUserAgentIdAssignment(userAgentId);
}

function extractDomAssignmentUrl(assignment: IAssignment): string[] {
  return assignment.pagesByPlugin['browser-dom-environment'].map(p => p.url);
}

async function saveDomAssignmentOutput(
  userAgentId: string,
  assignment: IAssignment,
  name: string,
  features: string,
  i: number,
): Promise<void> {
  await Fs.mkdir(baseDomsDir, { recursive: true });
  const tmpDir = await Fs.mkdtemp(Path.join(baseDomsDir, '.local-'));
  try {
    const tmpFilesDir = await saveAssignmentToProfileDir(assignment, tmpDir);
    const tmpFileNames = await Fs.readdir(tmpFilesDir);

    const filesDirName = `${userAgentId.replace('chrome', name).replace('-headless', '')}--${
      features || 'none'
    }`;
    const filesDir = Path.join(baseDomsDir, filesDirName);
    if (!(await existsAsync(filesDir))) await Fs.mkdir(filesDir, { recursive: true });

    for (const tmpFileName of tmpFileNames) {
      const newFileName = tmpFileName.replace('.json.gz', `--${i}.json.gz`);
      await Fs.rename(`${tmpFilesDir}/${tmpFileName}`, `${filesDir}/${newFileName}`);
    }
  } finally {
    await Fs.rm(tmpDir, { recursive: true, force: true });
  }
  console.log(`SAVED ${assignment.id} -> ${userAgentId}`);
}
