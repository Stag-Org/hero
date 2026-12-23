"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.analyzePool = analyzePool;
const Fs = require("fs");
const Path = require("path");
const analyze_1 = require("@double-agent/analyze");
const CheckGenerator_1 = require("@double-agent/analyze-http2-session/lib/CheckGenerator");
const ProfileUtils_1 = require("@double-agent/config/lib/ProfileUtils");
const IUserAgentToTest_1 = require("@double-agent/config/interfaces/IUserAgentToTest");
const doubleAgent_1 = require("./doubleAgent");
function analyzePool(dataDir) {
    const pickType = IUserAgentToTest_1.UserAgentToTestPickType.popular;
    const sessionsDir = Path.join(dataDir, `overtime-${pickType}`);
    const sessionDirs = Fs.existsSync(sessionsDir)
        ? Fs.readdirSync(sessionsDir).filter(x => x.startsWith(pickType))
        : [];
    const fingerprintCounts = new Map();
    const ja4s = new Set();
    const akamais = new Set();
    let fingerprintsCollected = 0;
    let tlsCollected = 0;
    let http2Collected = 0;
    const pageTimes = [];
    let shortestPageGapMs = Infinity;
    for (const dirName of sessionDirs) {
        const userAgentId = dirName.replace(/^[^:]+:/, '');
        const rawDataDir = Path.join(sessionsDir, dirName, 'raw-data');
        const paths = Fs.existsSync(rawDataDir) ? (0, ProfileUtils_1.extractProfilePathsMap)(rawDataDir, userAgentId) : {};
        const read = (pluginId) => {
            const path = paths[pluginId]?.[userAgentId];
            return path ? (0, ProfileUtils_1.importProfile)(path) : undefined;
        };
        const fingerprint = read('browser-fingerprints')?.data?.[0]?.browserHash;
        if (fingerprint) {
            fingerprintsCollected += 1;
            fingerprintCounts.set(fingerprint, (fingerprintCounts.get(fingerprint) ?? 0) + 1);
        }
        const tls = read('tls-clienthello')?.data;
        const ja4 = tls?.connections?.[0]?.ja4 ?? tls?.clientHello?.ja4;
        if (ja4) {
            tlsCollected += 1;
            ja4s.add(ja4);
        }
        const http2Sessions = read('http2-session')?.data?.sessions ?? [];
        const akamai = http2Sessions.map(x => (0, CheckGenerator_1.getAkamaiFingerprint)(x.activity)).find(Boolean);
        if (akamai) {
            http2Collected += 1;
            akamais.add(akamai);
        }
        const requestsPath = Path.join(sessionsDir, dirName, 'requests.json');
        if (Fs.existsSync(requestsPath)) {
            const requests = JSON.parse(Fs.readFileSync(requestsPath, 'utf8'));
            const documents = requests
                .filter(x => x.resourceType === 'Document')
                .map(x => new Date(x.time).getTime())
                .sort((a, b) => a - b);
            pageTimes.push(...documents);
            for (let i = 1; i < documents.length; i += 1) {
                shortestPageGapMs = Math.min(shortestPageGapMs, documents[i] - documents[i - 1]);
            }
        }
    }
    let doubleAgentScore = 100;
    if (sessionDirs.length) {
        const results = new analyze_1.default(sessionDirs.length, doubleAgent_1.probesDataDir).addOverTime(sessionsDir, pickType);
        for (const { flags } of results) {
            for (const flag of flags)
                doubleAgentScore = Math.min(doubleAgentScore, flag.humanScore);
        }
    }
    pageTimes.sort((a, b) => a - b);
    const minutes = pageTimes.length > 1 ? (pageTimes.at(-1) - pageTimes[0]) / 60e3 : 0;
    return {
        sessions: sessionDirs.length,
        fingerprints: {
            collected: fingerprintsCollected,
            distinct: fingerprintCounts.size,
            largestShare: fingerprintsCollected
                ? round(Math.max(...fingerprintCounts.values()) / fingerprintsCollected)
                : 0,
            doubleAgentScore: round(doubleAgentScore),
        },
        tls: { collected: tlsCollected, distinctJa4: ja4s.size },
        http2: { collected: http2Collected, distinctAkamai: akamais.size },
        pacing: {
            minutes: round(minutes),
            pagesPerMinute: minutes ? round(pageTimes.length / minutes) : 0,
            shortestPageGapMs: Number.isFinite(shortestPageGapMs) ? shortestPageGapMs : 0,
        },
    };
}
function round(value) {
    return Math.round(value * 100) / 100;
}
//# sourceMappingURL=doubleAgentPool.js.map