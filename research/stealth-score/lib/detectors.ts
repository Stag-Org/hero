import type Hero from '@stag-org/hero';

export type CheckStatus = 'pass' | 'warn' | 'fail' | 'na';

export interface ICheckResult {
  id: string;
  status: CheckStatus;
  // goes to the private report only
  detail?: unknown;
  // ids of the DoubleAgent probes behind the check, when it stands for several
  probes?: string[];
}

export interface IPatch {
  file: string;
  reason: string;
  find: string | RegExp;
  replace: string;
}

export interface IDetector {
  id: string;
  name: string;
  // folder under stealth-score/public
  directory: string;
  // path (and query) the browsers open
  entry: string;
  // file the harness script is added to
  entryFile: string;
  // information only: its results are reported but never fail the job
  informational?: boolean;
  // checks that warn on Linux when the profile claims another OS, and can't be avoided there. Failing one counts
  osBoundChecks?: string[];
  // results list only the checks that flagged something (DoubleAgent): a check left out passed. Other detectors
  // report every check, so one left out is missing
  reportsFailuresOnly?: boolean;
  // the same for groups of checks, by the start of their ids: "lie" for "lie:<api>". The group's "<start>:collected"
  // check says whether the detector ran it
  failuresOnlyGroups?: string[];
  patches: IPatch[];
  // files served that don't exist upstream (our own pages)
  generatedFiles?: Record<string, string>;
  collector: {
    // page-side function source: true once the detector has finished
    ready: string;
    // page-side function source: returns the results to POST (JSON-able)
    collect: string;
    // report no sooner than this after the harness script ran (time-window tests need it)
    reportAfterMs: number;
    // report whatever there is after this
    giveUpAfterMs: number;
  };
  toChecks(results: any): ICheckResult[];
  // what a Hero script typically does on the page, so that driver traces have a chance to show
  driveHero?(hero: Hero): Promise<void>;
}

function rebrowserStatus(rating: number): CheckStatus {
  if (rating >= 1) return 'fail';
  if (rating > 0) return 'warn';
  if (rating < 0) return 'pass';
  return 'na';
}

/**
 * https://github.com/rebrowser/rebrowser-bot-detector: 20 tests for CDP and automation-tool leaks.
 */
const rebrowser: IDetector = {
  id: 'rebrowser',
  name: 'rebrowser-bot-detector',
  directory: 'rebrowser-bot-detector',
  entry: '/',
  entryFile: 'index.html',
  osBoundChecks: ['platformMismatch'],
  patches: [
    {
      file: 'index.html',
      reason: 'drop Cloudflare Insights from the page CSP',
      find: ' https://static.cloudflareinsights.com https://cloudflareinsights.com',
      replace: '',
    },
    {
      file: 'index.js',
      reason:
        'useragent: read the latest stable Chrome from a local stub instead of chromiumdash.appspot.com',
      find: "'https://chromiumdash.appspot.com/fetch_releases?channel=Stable&platform=Windows&num=1&offset=0'",
      replace: "'/__stub/chromiumdash/fetch_releases'",
    },
    {
      file: 'index.js',
      reason:
        'bypassCsp: load the probe script from the other loopback site (which the page CSP must block) instead of w3schools.com',
      find: "'https://www.w3schools.com/js/myScript.js'",
      replace:
        "`${location.protocol}//${location.hostname === 'localhost' ? '127.0.0.1' : 'localhost'}:${location.port}/__stub/csp-probe.js`",
    },
  ],
  collector: {
    // runtimeEnableLeak and cdpBindingGlobals sample every 100 ms for the first 10 s
    reportAfterMs: 12e3,
    giveUpAfterMs: 30e3,
    ready: `() => Array.isArray(window.detections) &&
      ['useragent', 'headless', 'workerConsistency', 'nativeTampering', 'storagePartitioning']
        .every(type => window.detections.some(x => x.type === type))`,
    collect: `() => window.detections.map(x => ({ type: x.type, rating: x.rating, debug: x.debug }))`,
  },
  toChecks(results: { type: string; rating: number; debug: unknown }[]): ICheckResult[] {
    return results.map(x => ({ id: x.type, status: rebrowserStatus(x.rating), detail: x.debug }));
  },
  async driveHero(hero) {
    // the calls its "How to run" section asks for. Hero queries the DOM from an isolated world, so the
    // page's hooks on getElementById and getElementsByClassName should not see them
    await hero.document.getElementById('detections-json').tagName;
    await hero.document.getElementsByClassName('div').length;
    // a main-world call, as a script that reads page variables makes
    await hero.getJsValue('window.dummyFn()', { world: 'main' });
  },
};

/**
 * https://github.com/abrahamjuliot/creepjs: fingerprint lies, headless and stealth signals.
 */
const creepjs: IDetector = {
  id: 'creepjs',
  name: 'CreepJS',
  directory: 'creepjs',
  entry: '/',
  entryFile: 'index.html',
  osBoundChecks: ['likeHeadless.hasKnownBgColor'],
  failuresOnlyGroups: ['lie', 'trash'],
  patches: [
    {
      file: 'creep.js',
      reason:
        'WebRTC: no STUN servers (CreepJS asks two Google STUN servers for the public IP address)',
      find: /iceServers: \[\s*\{\s*urls: \[[^\]]*\],\s*\},\s*\],/,
      replace: 'iceServers: [],',
    },
  ],
  collector: {
    reportAfterMs: 2e3,
    giveUpAfterMs: 45e3,
    ready: `() => !!window.Fingerprint`,
    collect: `() => {
      const fp = window.Fingerprint;
      const headless = fp.headless || {};
      return {
        likeHeadless: headless.likeHeadless,
        headless: headless.headless,
        stealth: headless.stealth,
        lies: fp.lies && fp.lies.data,
        trash: fp.trash,
        capturedErrors: fp.capturedErrors,
      };
    }`,
  },
  toChecks(results: {
    likeHeadless?: Record<string, boolean>;
    headless?: Record<string, boolean>;
    stealth?: Record<string, boolean>;
    lies?: Record<string, string[]>;
    trash?: { trashBin?: { name: string; value: unknown }[] };
  }): ICheckResult[] {
    const checks: ICheckResult[] = [
      { id: 'lie:collected', status: results.lies ? 'pass' : 'na' },
      { id: 'trash:collected', status: results.trash?.trashBin ? 'pass' : 'na' },
    ];
    for (const [group, failStatus] of [
      ['likeHeadless', 'warn'],
      ['headless', 'fail'],
      ['stealth', 'fail'],
    ] as const) {
      for (const [key, value] of Object.entries(results[group] ?? {})) {
        checks.push({ id: `${group}.${key}`, status: value ? failStatus : 'pass', detail: value });
      }
    }
    for (const [api, lies] of Object.entries(results.lies ?? {})) {
      checks.push({ id: `lie:${api}`, status: 'fail', detail: lies });
    }
    // one check per trashed API; its reasons go to the details
    const trash = new Map<string, unknown[]>();
    for (const item of results.trash?.trashBin ?? []) {
      if (!trash.has(item.name)) trash.set(item.name, []);
      trash.get(item.name).push(item.value);
    }
    for (const [name, reasons] of trash) {
      checks.push({ id: `trash:${name}`, status: 'warn', detail: reasons });
    }
    return checks;
  },
};

/**
 * https://github.com/fingerprintjs/BotD: FingerprintJS's open-source bot detection library. Runs on a page of our
 * own; monitoring is off, so it sends nothing anywhere.
 */
const botd: IDetector = {
  id: 'botd',
  name: 'BotD',
  directory: 'botd',
  entry: '/',
  entryFile: 'index.html',
  patches: [],
  generatedFiles: {
    'index.html': `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>BotD</title></head>
<body>
<pre id="botd-result"></pre>
<script type="module">
  import { load } from './botd.esm.js';
  const output = document.getElementById('botd-result');
  try {
    // monitoring: false turns off the sampled request to openfpcdn.io
    const detector = await load({ monitoring: false });
    const verdict = detector.detect();
    output.textContent = JSON.stringify({ verdict, detections: detector.getDetections() });
  } catch (error) {
    output.textContent = JSON.stringify({ error: String(error) });
  }
</script>
</body>
</html>
`,
  },
  collector: {
    reportAfterMs: 1e3,
    giveUpAfterMs: 20e3,
    ready: `() => document.getElementById('botd-result').textContent !== ''`,
    collect: `() => JSON.parse(document.getElementById('botd-result').textContent)`,
  },
  toChecks(results: {
    verdict?: { bot: boolean; botKind?: string };
    detections?: Record<string, { bot: boolean; botKind?: string }>;
    error?: string;
  }): ICheckResult[] {
    // no verdict at all: comparing it would pass when it fails for the control too
    if (results.error) throw new Error(`BotD did not run: ${results.error}`);
    const checks: ICheckResult[] = [
      { id: 'verdict', status: results.verdict?.bot ? 'fail' : 'pass', detail: results.verdict },
    ];
    for (const [name, detection] of Object.entries(results.detections ?? {})) {
      checks.push({ id: name, status: detection.bot ? 'fail' : 'pass', detail: detection });
    }
    return checks;
  },
};

/**
 * https://github.com/kaliiiiiiiiii/brotector: older webdriver checks (last updated December 2024). It lists Hero as
 * detected. Information only.
 */
const brotector: IDetector = {
  id: 'brotector',
  name: 'Brotector',
  directory: 'brotector',
  // crash=false: report detections instead of crashing the page
  entry: '/?crash=false',
  entryFile: 'index.html',
  informational: true,
  patches: [],
  collector: {
    reportAfterMs: 8e3,
    giveUpAfterMs: 20e3,
    ready: `() => !!window.brotector`,
    collect: `async () => {
      // its repeating checks start only after init() finishes (it waits for a PDF frame to load)
      const initDone = await Promise.race([
        window.brotector.init_done.then(() => true),
        new Promise(resolve => setTimeout(() => resolve(false), 100)),
      ]);
      const detections = window.brotector.detections.map(x => {
        let data;
        try {
          data = JSON.parse(JSON.stringify(x.data === undefined ? null : x.data));
        } catch (e) {
          data = String(x.data);
        }
        return { detection: x.detection, type: x.type, score: x.score, data };
      });
      return { initDone, detections };
    }`,
  },
  toChecks(results: {
    initDone: boolean;
    detections: { detection: string; type?: string; score: number; data: unknown }[];
  }): ICheckResult[] {
    const byId = new Map<string, ICheckResult>();
    byId.set('initialized', { id: 'initialized', status: results.initDone ? 'pass' : 'fail' });
    for (const item of results.detections) {
      const status: CheckStatus = item.score >= 0.5 ? 'fail' : 'warn';
      const existing = byId.get(item.detection);
      if (!existing || (existing.status === 'warn' && status === 'fail')) {
        byId.set(item.detection, { id: item.detection, status, detail: item });
      }
    }
    return [...byId.values()];
  },
  async driveHero(hero) {
    // the click its own Hero example makes
    await hero.click(hero.document.querySelector('#clickHere'));
  },
};

export const detectors: IDetector[] = [rebrowser, creepjs, botd, brotector];
