"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.skippedPluginIds = exports.probesDataDir = void 0;
exports.userAgentIdFor = userAgentIdFor;
exports.generateProbes = generateProbes;
exports.checkHostsAndCertificates = checkHostsAndCertificates;
exports.certificateSpkiFlag = certificateSpkiFlag;
exports.startCollect = startCollect;
exports.writeUserAgentsToTest = writeUserAgentsToTest;
exports.runAssignments = runAssignments;
exports.analyzeAssignment = analyzeAssignment;
const doubleAgentEnv_1 = require("./doubleAgentEnv");
Object.defineProperty(exports, "probesDataDir", { enumerable: true, get: function () { return doubleAgentEnv_1.probesDataDir; } });
// eslint-disable-next-line import/order
const Dns = require("dns");
const Fs = require("fs");
const Path = require("path");
const crypto_1 = require("crypto");
const analyze_1 = require("@double-agent/analyze");
const collect_1 = require("@double-agent/collect");
const Certs_1 = require("@double-agent/collect/servers/Certs");
const Server_1 = require("@double-agent/collect-controller/lib/Server");
const config_1 = require("@double-agent/config");
const IUserAgentToTest_1 = require("@double-agent/config/interfaces/IUserAgentToTest");
const AssignmentRunner_1 = require("@double-agent/runner/lib/AssignmentRunner");
const collectUserAgentsToTest_1 = require("@double-agent/runner/lib/collectUserAgentsToTest");
const extractFoundationalProbes_1 = require("@double-agent/runner/lib/extractFoundationalProbes");
const importFoundationalProfiles_1 = require("@double-agent/runner/lib/importFoundationalProfiles");
// The TCP plugin needs root to capture packets, and Hero and the control share the machine's TCP stack, so its
// checks couldn't tell them apart. Neither browser loads its page.
exports.skippedPluginIds = ['tcp'];
function userAgentIdFor(profileId, browserId) {
    return `${profileId}--${browserId}`;
}
/**
 * Generates probes from the real-browser profiles of one Chrome version (every operating system that has one).
 */
async function generateProbes(browserId, workDir, userAgentIds) {
    const sourceDir = Path.join(config_1.default.profilesDataDir, 'profiles');
    const missing = userAgentIds.filter(id => !Fs.existsSync(Path.join(sourceDir, id)));
    if (missing.length) {
        throw new Error(`DoubleAgent needs real-browser profiles of ${missing.join(', ')} in ${sourceDir}. Clone ` +
            'Stag-Org/browser-profile-data next to this repository, or set DA_PROFILES_DATA_DIR to a clone ' +
            '(a sparse checkout of profiles/*--<browser id> is enough).');
    }
    const profilesDir = Path.join(workDir, 'profiles');
    await Fs.promises.rm(profilesDir, { recursive: true, force: true });
    await Fs.promises.rm(doubleAgentEnv_1.probesDataDir, { recursive: true, force: true });
    await (0, importFoundationalProfiles_1.default)(profilesDir, { browserIds: [browserId] });
    await (0, extractFoundationalProbes_1.default)(profilesDir);
}
/**
 * DoubleAgent serves four host names over https with a self-signed certificate.
 */
async function checkHostsAndCertificates() {
    (0, Certs_1.checkSetup)();
    const wrong = [];
    for (const domain of Object.values(config_1.default.collect.domains)) {
        const { address } = await Dns.promises.lookup(domain).catch(() => ({ address: 'nothing' }));
        if (address !== '127.0.0.1' && address !== '::1')
            wrong.push(`${domain} (${address})`);
    }
    if (wrong.length) {
        throw new Error(`These DoubleAgent host names must resolve to 127.0.0.1: ${wrong.join(', ')}. Add them to /etc/hosts ` +
            '(in CI: /etc/netns/<namespace>/hosts). See stealth-score/README.md.');
    }
}
/**
 * Chrome flag that accepts DoubleAgent's self-signed certificate (by its public key) and no other.
 */
function certificateSpkiFlag() {
    const certPath = Path.join(Path.dirname(require.resolve('@double-agent/collect/servers/Certs')), '..', 'certs', 'fullchain.pem');
    const cert = new crypto_1.X509Certificate(Fs.readFileSync(certPath));
    const spki = cert.publicKey.export({ type: 'spki', format: 'der' });
    return `--ignore-certificate-errors-spki-list=${(0, crypto_1.createHash)('sha256').update(spki).digest('base64')}`;
}
async function startCollect() {
    const server = new Server_1.default(new collect_1.default(), config_1.default.collect.port);
    // Server.start only logs a listen error, so don't wait forever
    const timeout = new Promise((_resolve, reject) => setTimeout(() => reject(new Error(`DoubleAgent could not listen on port ${config_1.default.collect.port}`)), 15e3).unref());
    await Promise.race([server.start(), timeout]);
    return server;
}
async function writeUserAgentsToTest(browserId, userAgentIds, path, options = {}) {
    const all = await (0, collectUserAgentsToTest_1.collectUserAgentsToTest)({ browserIds: [browserId] });
    const userAgents = all.filter(x => userAgentIds.includes(userAgentIdFor(x.operatingSystemId, x.browserId)));
    if (options.overTime) {
        // DoubleAgent adds over-time sessions (Config.collect.overTimeSessionCount) for "popular" user agents
        for (const userAgent of userAgents) {
            userAgent.pickTypes = [IUserAgentToTest_1.UserAgentToTestPickType.popular];
            userAgent.usagePercent = {
                [IUserAgentToTest_1.UserAgentToTestPickType.popular]: 100 / userAgents.length,
                [IUserAgentToTest_1.UserAgentToTestPickType.random]: 0,
            };
        }
    }
    if (userAgents.length !== userAgentIds.length) {
        throw new Error(`No probes for some of ${userAgentIds.join(', ')}`);
    }
    await Fs.promises.mkdir(Path.dirname(path), { recursive: true });
    await Fs.promises.writeFile(path, JSON.stringify(userAgents, null, 2));
}
async function runAssignments(factory, userAgentsToTestPath, dataDir, concurrency) {
    await Fs.promises.rm(dataDir, { recursive: true, force: true });
    await new AssignmentRunner_1.default(factory, userAgentsToTestPath, dataDir, concurrency).run();
}
/**
 * Scores one assignment's collected data against the probes and returns one check per flagged probe (ordered
 * lists such as header order count once per list), plus a "collected" check per plugin.
 */
function analyzeAssignment(dataDir, userAgentId, expectedPluginIds) {
    const rawDataDir = Path.join(dataDir, 'individual', userAgentId, 'raw-data');
    const files = Fs.existsSync(rawDataDir) ? Fs.readdirSync(rawDataDir) : [];
    const collected = new Set(files.map(x => x.replace(/(--[^.]+)?\.json(\.gz)?$/, '')));
    const checks = new Map();
    for (const pluginId of expectedPluginIds) {
        const id = `${pluginId}:collected`;
        checks.set(id, {
            id,
            status: collected.has(pluginId) ? 'pass' : 'fail',
            detail: collected.has(pluginId) ? '' : 'the plugin received no data',
        });
    }
    const analyze = new analyze_1.default(1, doubleAgentEnv_1.probesDataDir);
    const flags = files.length
        ? analyze.addIndividual(Path.join(dataDir, 'individual'), userAgentId)
        : [];
    // a plugin with data but no probes for this user agent wasn't scored: that isn't a pass (#217). The control has
    // the same probes, so this counts against Hero only where the control was scored.
    for (const pluginId of analyze.incompleteByUserAgentId[userAgentId] ?? []) {
        if (!collected.has(pluginId))
            continue;
        const id = `${pluginId}:scored`;
        checks.set(id, { id, status: 'fail', detail: 'no probes for this user agent' });
    }
    for (const flag of flags) {
        const id = checkIdFor(flag);
        const status = flag.humanScore === 0 ? 'fail' : 'warn';
        const detail = `expected ${signatureValue(flag.checkSignature)}; got ${signatureValue(flag.invalidCheckSignature)}`;
        const existing = checks.get(id);
        if (!existing) {
            checks.set(id, { id, status, detail });
        }
        else {
            if (status === 'fail')
                existing.status = 'fail';
            const details = String(existing.detail ?? '');
            if (!details.includes(detail))
                existing.detail = `${details}\n${detail}`;
        }
    }
    return { checks: [...checks.values()], probes: countProbes(userAgentId) };
}
function checkIdFor(flag) {
    if (flag.checkName === 'ArrayOrderIndexCheck') {
        // one probe per list item ("is X after A, B and before C?"): count the list once. The check id is
        // "<list path>:<item>:ArrayOrderIndexCheck"; an item can start with ':' (HTTP/2 pseudo-headers).
        const path = flag.checkId.replace(/:ArrayOrderIndexCheck$/, '');
        const listPath = /^(.*[^:]):(:?[^:]*)$/.exec(path)?.[1] ?? path;
        return `${flag.pluginId}:${listPath}:order`;
    }
    return `${flag.pluginId}:${flag.checkId}`;
}
function signatureValue(signature) {
    if (!signature || signature === '[None Provided]')
        return 'nothing';
    const value = signature.replace(/^.*?Check:?/, '');
    return value.length > 400 ? `${value.slice(0, 400)}...` : value || '(empty)';
}
function countProbes(userAgentId) {
    const dir = Path.join(doubleAgentEnv_1.probesDataDir, 'probe-buckets');
    let count = 0;
    for (const file of Fs.readdirSync(dir)) {
        const buckets = JSON.parse(Fs.readFileSync(Path.join(dir, file), 'utf8'));
        for (const bucket of buckets) {
            if (!bucket.userAgentIds.length || bucket.userAgentIds.includes(userAgentId)) {
                count += bucket.probeIds.length;
            }
        }
    }
    return count;
}
//# sourceMappingURL=doubleAgent.js.map