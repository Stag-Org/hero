import { probesDataDir } from './doubleAgentEnv';
import * as Dns from 'dns';
import * as Fs from 'fs';
import * as Path from 'path';
import { createHash, X509Certificate } from 'crypto';
import Analyze from '@double-agent/analyze';
import { IResultFlag } from '@double-agent/analyze/lib/Plugin';
import Collect from '@double-agent/collect';
import { checkSetup as checkCertificates } from '@double-agent/collect/servers/Certs';
import CollectServer from '@double-agent/collect-controller/lib/Server';
import { userAgentIdFromProfileDir } from '@double-agent/config/lib/ProfileUtils';
import Config from '@double-agent/config';
import { UserAgentToTestPickType } from '@double-agent/config/interfaces/IUserAgentToTest';
import { IRunnerFactory } from '@double-agent/runner/interfaces/IRunnerFactory';
import AssignmentRunner from '@double-agent/runner/lib/AssignmentRunner';
import { collectUserAgentsToTest } from '@double-agent/runner/lib/collectUserAgentsToTest';
import extractFoundationalProbes from '@double-agent/runner/lib/extractFoundationalProbes';
import importFoundationalProfiles from '@double-agent/runner/lib/importFoundationalProfiles';
import { CheckStatus, ICheckResult } from './detectors';
import { ensureCertificate } from './doubleAgentCertificate';

/**
 * DoubleAgent (double-agent/ in this repository) collects what a browser sends and runs across ~15 plugins (TLS,
 * HTTP/2, headers, cookies, DOM environment, codecs, fonts...) and scores it against "probes": the values real
 * browsers produced. The probes come from Stag-Org/browser-profile-data, which holds profiles of real Chrome
 * collected on BrowserStack for each operating system.
 *
 * Here everything runs on loopback: DoubleAgent's servers, Hero and the control browser.
 */

export { probesDataDir };

// The TCP plugin needs root to capture packets, and Hero and the control share the machine's TCP stack, so its
// checks couldn't tell them apart. The HTTP/3 plugin needs a direct connection, which Hero never has behind its proxy.
// Neither browser loads their pages.
export const skippedPluginIds = ['tcp', 'http3-upgrade'];

export function userAgentIdFor(profileId: string, browserId: string): string {
  return `${profileId}--${browserId}`;
}

/**
 * Generates probes from the real-browser profiles of one Chrome version (every operating system that has one).
 */
export async function generateProbes(
  browserId: string,
  workDir: string,
  userAgentIds: string[],
): Promise<void> {
  const sourceDir = Path.join(Config.profilesDataDir, 'profiles');
  const available = new Set(
    (Fs.existsSync(sourceDir) ? Fs.readdirSync(sourceDir, { withFileTypes: true }) : [])
      .filter(x => x.isDirectory())
      .map(x => userAgentIdFromProfileDir(x.name)),
  );
  const missing = userAgentIds.filter(id => !available.has(id));
  if (missing.length) {
    throw new Error(
      `DoubleAgent needs real-browser profiles of ${missing.join(', ')} in ${sourceDir}. Clone ` +
        'Stag-Org/browser-profile-data next to this repository, or set DA_PROFILES_DATA_DIR to a clone ' +
        '(a sparse checkout of profiles/*--<browser id> is enough).',
    );
  }
  const profilesDir = Path.join(workDir, 'profiles');
  await Fs.promises.rm(profilesDir, { recursive: true, force: true });
  await Fs.promises.rm(probesDataDir, { recursive: true, force: true });
  await importFoundationalProfiles(profilesDir, { browserIds: [browserId] });
  await extractFoundationalProbes(profilesDir);
}

const certsDir = Path.resolve(
  Path.dirname(require.resolve('@double-agent/collect/servers/Certs')),
  '../certs',
);

/**
 * DoubleAgent serves four host names over https with a self-signed certificate, created here when it's missing or
 * expired.
 */
export async function checkHostsAndCertificates(): Promise<void> {
  if (!Config.collect.enableLetsEncrypt) {
    ensureCertificate(certsDir, Object.values(Config.collect.domains));
  }
  checkCertificates();
  const wrong: string[] = [];
  for (const domain of Object.values(Config.collect.domains)) {
    const { address } = await Dns.promises.lookup(domain).catch(() => ({ address: 'nothing' }));
    if (address !== '127.0.0.1' && address !== '::1') wrong.push(`${domain} (${address})`);
  }
  if (wrong.length) {
    throw new Error(
      `These DoubleAgent host names must resolve to 127.0.0.1: ${wrong.join(', ')}. Add them with ` +
        '`sudo research/stealth-score/scripts/hosts.sh add` (on Windows, to the hosts file; in CI, to ' +
        '/etc/netns/<namespace>/hosts). See stealth-score/README.md.',
    );
  }
}

/**
 * Chrome flag that accepts DoubleAgent's self-signed certificate (by its public key) and no other.
 */
export function certificateSpkiFlag(): string {
  const cert = new X509Certificate(Fs.readFileSync(Path.join(certsDir, 'fullchain.pem')));
  const spki = cert.publicKey.export({ type: 'spki', format: 'der' });
  return `--ignore-certificate-errors-spki-list=${createHash('sha256').update(spki).digest('base64')}`;
}

export async function startCollect(): Promise<CollectServer> {
  const server = new CollectServer(new Collect(), Config.collect.port);
  // Server.start only logs a listen error, so don't wait forever
  const timeout = new Promise<never>((_resolve, reject) =>
    setTimeout(
      () => reject(new Error(`DoubleAgent could not listen on port ${Config.collect.port}`)),
      15e3,
    ).unref(),
  );
  await Promise.race([server.start(), timeout]);
  return server;
}

export async function writeUserAgentsToTest(
  browserId: string,
  userAgentIds: string[],
  path: string,
  options: { overTime?: boolean } = {},
): Promise<void> {
  const all = await collectUserAgentsToTest({ browserIds: [browserId] });
  const userAgents = all.filter(x =>
    userAgentIds.includes(userAgentIdFor(x.operatingSystemId, x.browserId)),
  );
  if (options.overTime) {
    // DoubleAgent adds over-time sessions (Config.collect.overTimeSessionCount) for "popular" user agents
    for (const userAgent of userAgents) {
      userAgent.pickTypes = [UserAgentToTestPickType.popular];
      userAgent.usagePercent = {
        [UserAgentToTestPickType.popular]: 100 / userAgents.length,
        [UserAgentToTestPickType.random]: 0,
      };
    }
  }
  if (userAgents.length !== userAgentIds.length) {
    throw new Error(`No probes for some of ${userAgentIds.join(', ')}`);
  }
  await Fs.promises.mkdir(Path.dirname(path), { recursive: true });
  await Fs.promises.writeFile(path, JSON.stringify(userAgents, null, 2));
}

export async function runAssignments(
  factory: IRunnerFactory,
  userAgentsToTestPath: string,
  dataDir: string,
  concurrency: number,
  assignmentType?: 'OverTime',
): Promise<void> {
  await Fs.promises.rm(dataDir, { recursive: true, force: true });
  await new AssignmentRunner(
    factory,
    userAgentsToTestPath,
    dataDir,
    concurrency,
    assignmentType,
  ).run();
}

export interface IDoubleAgentResult {
  checks: ICheckResult[];
  // Individual probes actually evaluated for this assignment.
  probes: number;
}

/**
 * Scores one assignment's collected data against the probes and returns one check per flagged probe (ordered
 * lists such as header order count once per list), plus a "collected" check per plugin.
 */
export function analyzeAssignment(
  dataDir: string,
  userAgentId: string,
  expectedPluginIds: string[],
): IDoubleAgentResult {
  const rawDataDir = Path.join(dataDir, 'individual', userAgentId, 'raw-data');
  const files = Fs.existsSync(rawDataDir) ? Fs.readdirSync(rawDataDir) : [];
  const collected = new Set(files.map(x => x.replace(/(--[^.]+)?\.json(\.gz)?$/, '')));

  const checks = new Map<string, ICheckResult>();
  for (const pluginId of expectedPluginIds) {
    const id = `${pluginId}:collected`;
    checks.set(id, {
      id,
      status: collected.has(pluginId) ? 'pass' : 'fail',
      detail: collected.has(pluginId) ? '' : 'the plugin received no data',
    });
  }

  const analyze = new Analyze(1, probesDataDir);
  const flags = files.length
    ? analyze.addIndividual(Path.join(dataDir, 'individual'), userAgentId)
    : [];
  // a plugin with data but no probes for this user agent wasn't scored: that isn't a pass (#217). The control has
  // the same probes, so this counts against Hero only where the control was scored.
  for (const pluginId of analyze.incompleteByUserAgentId[userAgentId] ?? []) {
    if (!collected.has(pluginId)) continue;
    const id = `${pluginId}:scored`;
    checks.set(id, { id, status: 'fail', detail: 'no probes for this user agent' });
  }
  for (const flag of flags) {
    const id = checkIdFor(flag);
    const status: CheckStatus = flag.humanScore === 0 ? 'fail' : 'warn';
    const detail = `expected ${signatureValue(flag.checkSignature)}; got ${signatureValue(flag.invalidCheckSignature)}`;
    const existing = checks.get(id);
    if (!existing) {
      checks.set(id, { id, status, detail, probes: [flag.probeId] });
    } else {
      existing.probes?.push(flag.probeId);
      if (status === 'fail') existing.status = 'fail';
      const details = String(existing.detail ?? '');
      if (!details.includes(detail)) existing.detail = `${details}\n${detail}`;
    }
  }

  let probes = 0;
  for (const plugin of analyze.plugins) {
    probes += plugin.evaluatedProbes;
    if (plugin.runIndividual && collected.has(plugin.id) && !plugin.evaluatedProbes) {
      const id = plugin.id + ':scored';
      if (!checks.has(id))
        checks.set(id, { id, status: 'fail', detail: 'no individual probes evaluated' });
    }
  }
  return { checks: [...checks.values()], probes };
}

function checkIdFor(flag: IResultFlag): string {
  if (flag.checkName === 'ArrayOrderIndexCheck') {
    // one probe per list item ("is X after A, B and before C?"): count the list once. The check id is
    // "<list path>:<item>:ArrayOrderIndexCheck"; an item can start with ':' (HTTP/2 pseudo-headers).
    const path = flag.checkId.replace(/:ArrayOrderIndexCheck$/, '');
    const listPath = /^(.*[^:]):(:?[^:]*)$/.exec(path)?.[1] ?? path;
    return `${flag.pluginId}:${listPath}:order`;
  }
  return `${flag.pluginId}:${flag.checkId}`;
}

function signatureValue(signature: string): string {
  if (!signature || signature === '[None Provided]') return 'nothing';
  const value = signature.replace(/^.*?Check:?/, '');
  return value.length > 400 ? `${value.slice(0, 400)}...` : value || '(empty)';
}
