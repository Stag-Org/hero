import { probesDataDir } from './doubleAgentEnv';
import CollectServer from '@double-agent/collect-controller/lib/Server';
import { IRunnerFactory } from '@double-agent/runner/interfaces/IRunnerFactory';
import { ICheckResult } from './detectors';
/**
 * DoubleAgent (double-agent/ in this repository) collects what a browser sends and runs across ~15 plugins (TLS,
 * HTTP/2, headers, cookies, DOM environment, codecs, fonts...) and scores it against "probes": the values real
 * browsers produced. The probes come from Stag-Org/browser-profile-data, which holds profiles of real Chrome
 * collected on BrowserStack for each operating system.
 *
 * Here everything runs on loopback: DoubleAgent's servers, Hero and the control browser.
 */
export { probesDataDir };
export declare const skippedPluginIds: string[];
export declare function userAgentIdFor(profileId: string, browserId: string): string;
/**
 * Generates probes from the real-browser profiles of one Chrome version (every operating system that has one).
 */
export declare function generateProbes(browserId: string, workDir: string, userAgentIds: string[]): Promise<void>;
/**
 * DoubleAgent serves four host names over https with a self-signed certificate.
 */
export declare function checkHostsAndCertificates(): Promise<void>;
/**
 * Chrome flag that accepts DoubleAgent's self-signed certificate (by its public key) and no other.
 */
export declare function certificateSpkiFlag(): string;
export declare function startCollect(): Promise<CollectServer>;
export declare function writeUserAgentsToTest(browserId: string, userAgentIds: string[], path: string, options?: {
    overTime?: boolean;
}): Promise<void>;
export declare function runAssignments(factory: IRunnerFactory, userAgentsToTestPath: string, dataDir: string, concurrency: number): Promise<void>;
export interface IDoubleAgentResult {
    checks: ICheckResult[];
    probes: number;
}
/**
 * Scores one assignment's collected data against the probes and returns one check per flagged probe (ordered
 * lists such as header order count once per list), plus a "collected" check per plugin.
 */
export declare function analyzeAssignment(dataDir: string, userAgentId: string, expectedPluginIds: string[]): IDoubleAgentResult;
