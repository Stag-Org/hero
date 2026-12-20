/**
 * Runs a pool of Hero sessions through DoubleAgent's over-time pages, as a scraper runs them, and reports what a
 * detector sees across sessions: repeated fingerprints, TLS or HTTP/2 fingerprints that change for one claimed
 * browser, and how fast pages are requested. Opt-in like doubleAgent.test.ts (HERO_STEALTH_SCORE=1);
 * HERO_STEALTH_POOL_SIZE sets the number of sessions (20). The summary goes to doubleagent-pool-summary.txt in
 * the reports folder, the full report to doubleagent-pool-report.json (local only).
 */
import '../lib/doubleAgentEnv';
