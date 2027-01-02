import * as Fs from 'fs';
import * as Path from 'path';
import Analyze from '@double-agent/analyze';
import { getAkamaiFingerprint } from '@double-agent/analyze-http2-session/lib/CheckGenerator';
import IFingerprintProfile from '@double-agent/collect-browser-fingerprints/interfaces/IProfile';
import IHttp2Profile from '@double-agent/collect-http2-session/interfaces/IProfile';
import ITlsProfile from '@double-agent/collect-tls-clienthello/interfaces/IProfile';
import { extractProfilePathsMap, importProfile } from '@double-agent/config/lib/ProfileUtils';
import { UserAgentToTestPickType } from '@double-agent/config/interfaces/IUserAgentToTest';
import { probesDataDir } from './doubleAgent';

/**
 * A scraper runs many sessions. A detector that sees them together can tell a pool from people: the same fingerprint
 * again and again, a TLS or HTTP/2 fingerprint that changes between sessions of one claimed browser, or pages
 * requested faster than people read them. This reads one DoubleAgent over-time run ("popular" pick type).
 */
export interface IPoolReport {
  chrome?: string;
  sessions: number;
  fingerprints: {
    // sessions that saved a fingerprint
    collected: number;
    distinct: number;
    // the share of sessions with the most common fingerprint (DoubleAgent flags more than 25%)
    largestShare: number;
    // DoubleAgent's own over-time score: the lowest human score of any session (100 = no session flagged).
    // Null when no session had data to score
    doubleAgentScore: number | null;
  };
  tls: { collected: number; distinctJa4: number };
  http2: { collected: number; distinctAkamai: number };
  pacing: {
    recordedSessions: number;
    // from the first request of the first session to the last request of the last
    minutes: number;
    pagesPerMinute: number;
    // the shortest gap between two document requests in one session
    shortestPageGapMs: number;
  };
}

export function analyzePool(dataDir: string): IPoolReport {
  const pickType = UserAgentToTestPickType.popular;
  const sessionsDir = Path.join(dataDir, `overtime-${pickType}`);
  const sessionDirs = Fs.existsSync(sessionsDir)
    ? Fs.readdirSync(sessionsDir).filter(x => x.startsWith(pickType))
    : [];

  const fingerprintCounts = new Map<string, number>();
  const ja4s = new Set<string>();
  const akamais = new Set<string>();
  let fingerprintsCollected = 0;
  let tlsCollected = 0;
  let http2Collected = 0;
  let recordedSessions = 0;
  const pageTimes: number[] = [];
  let shortestPageGapMs = Infinity;

  for (const dirName of sessionDirs) {
    const userAgentId = dirName.replace(/^[^:]+:/, '');
    const rawDataDir = Path.join(sessionsDir, dirName, 'raw-data');
    const paths = Fs.existsSync(rawDataDir) ? extractProfilePathsMap(rawDataDir, userAgentId) : {};
    const read = <T>(pluginId: string): T | undefined => {
      const path = paths[pluginId]?.[userAgentId];
      return path ? importProfile<T>(path) : undefined;
    };

    const fingerprint = read<IFingerprintProfile>('browser-fingerprints')?.data?.[0]?.browserHash;
    if (fingerprint) {
      fingerprintsCollected += 1;
      fingerprintCounts.set(fingerprint, (fingerprintCounts.get(fingerprint) ?? 0) + 1);
    }
    const tls = read<ITlsProfile>('tls-clienthello')?.data;
    const ja4 = tls?.connections?.[0]?.ja4 ?? tls?.clientHello?.ja4;
    if (ja4) {
      tlsCollected += 1;
      ja4s.add(ja4);
    }
    const http2Sessions = read<IHttp2Profile>('http2-session')?.data?.sessions ?? [];
    const akamai = http2Sessions.map(x => getAkamaiFingerprint(x.activity)).find(Boolean);
    if (akamai) {
      http2Collected += 1;
      akamais.add(akamai);
    }

    const requestsPath = Path.join(sessionsDir, dirName, 'requests.json');
    if (Fs.existsSync(requestsPath)) {
      const requests: { time: string; resourceType: string }[] = JSON.parse(
        Fs.readFileSync(requestsPath, 'utf8'),
      );
      const documents = requests
        .filter(x => x.resourceType === 'Document')
        .map(x => new Date(x.time).getTime())
        .filter(Number.isFinite)
        .sort((a, b) => a - b);
      if (documents.length) recordedSessions++;
      pageTimes.push(...documents);
      for (let i = 1; i < documents.length; i += 1) {
        shortestPageGapMs = Math.min(shortestPageGapMs, documents[i] - documents[i - 1]);
      }
    }
  }

  let doubleAgentScore = 100;
  if (sessionDirs.length) {
    const results = new Analyze(sessionDirs.length, probesDataDir).addOverTime(
      sessionsDir,
      pickType,
    );
    for (const { flags } of results) {
      for (const flag of flags) doubleAgentScore = Math.min(doubleAgentScore, flag.humanScore);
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
      doubleAgentScore:
        fingerprintsCollected || tlsCollected || http2Collected ? round(doubleAgentScore) : null,
    },
    tls: { collected: tlsCollected, distinctJa4: ja4s.size },
    http2: { collected: http2Collected, distinctAkamai: akamais.size },
    pacing: {
      recordedSessions,
      minutes: round(minutes),
      pagesPerMinute: minutes ? round(pageTimes.length / minutes) : 0,
      shortestPageGapMs: Number.isFinite(shortestPageGapMs) ? shortestPageGapMs : 0,
    },
  };
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
