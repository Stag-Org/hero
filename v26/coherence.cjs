// Prints what a website can read about the emulated device from a page, an iframe, a worker and the request
// headers, side by side, so that disagreements are easy to see. It runs the same collector as
// plugins/default-browser-emulator/test/coherence.test.ts (test/assets/identityCollector.ts).
//
// Usage: node v26/coherence.cjs [url] [options]
//   (no url)            serve a local HTTPS page that asks for every client hint, and read the page, a
//                       same-origin iframe, a worker and the headers of their requests
//   url                 open this page instead and read it, an about:blank iframe and a blob: worker
//   --os <id|all>       emulate this operating system of the default Chrome, eg windows-11, mac-os-15; or
//                       "all" for one session each. Default: a random one, as Hero picks it
//   --selector <s>      a userAgentSelector instead, eg "~ chrome >= 158 & windows = 11"
//   --raw               unmodified Chrome: no browser emulator (to compare against)
//   --proxy <url>       send the session through this upstream proxy (eg http://user:pass@host:port)
//   --headers <url>     with a url: also fetch this header echo service from the page and the worker
//                       (eg https://httpbin.org/headers)
//   --all               include long values (WebGL parameters, extensions, shader precision)
//   --json              print JSON instead of a table
//   --root <dir>        the folder whose node_modules has Hero (default: v26/, whose package.json links it)
const { createRequire } = require('node:module');
const fs = require('node:fs');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');

function parseArgs(argv) {
  const args = {
    url: null,
    os: null,
    selector: null,
    raw: false,
    proxy: null,
    headers: null,
    all: false,
    json: false,
    root: null,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--os') args.os = argv[++i];
    else if (arg === '--selector') args.selector = argv[++i];
    else if (arg === '--raw') args.raw = true;
    else if (arg === '--proxy') args.proxy = argv[++i];
    else if (arg === '--headers') args.headers = argv[++i];
    else if (arg === '--all') args.all = true;
    else if (arg === '--json') args.json = true;
    else if (arg === '--root') args.root = argv[++i];
    else if (arg === '--help' || arg === '-h') {
      console.log(fs.readFileSync(__filename, 'utf8').split('\nconst ')[0]);
      process.exit(0);
    } else if (!arg.startsWith('--') && !args.url) args.url = arg;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return args;
}

// header echo services answer in different shapes: [name, value] pairs, { headers: {...} } or {...}
function toHeaderPairs(json) {
  if (!json) return undefined;
  if (Array.isArray(json)) return json;
  const object = json.headers && typeof json.headers === 'object' ? json.headers : json;
  return Object.entries(object).map(([name, value]) => [
    name,
    Array.isArray(value) ? value.join(', ') : String(value),
  ]);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const root = path.resolve(args.root || __dirname);
  const req = createRequire(path.join(root, 'package.json'));
  // the local page has a self-signed test certificate (read when Hero loads)
  if (!args.url) process.env.ULX_MITM_ALLOW_INSECURE ||= 'true';
  process.env.ULX_DATA_DIR ||= fs.mkdtempSync(path.join(os.tmpdir(), 'hero-coherence-'));

  const Pool = req('@stag-org/unblocked-agent/lib/Pool').default;
  const { LoadStatus } = req('@stag-org/unblocked-specification/agent/browser/Location');
  const BrowserEmulator = req('@stag-org/default-browser-emulator').default;
  const { defaultBrowserEngine } = req('@stag-org/default-browser-emulator');
  // the emulator's own folder (its test assets are not published), wherever the root links it from
  const emulatorDir = path.dirname(req.resolve('@stag-org/default-browser-emulator/package.json'));
  const collector = req(path.join(emulatorDir, 'test/assets/identityCollector.js'));

  const chromeMajor = Number(defaultBrowserEngine.version.major);
  const selectorFor = osId => {
    const [, name, version] = osId.match(/^(mac-os|windows)-(.+)$/) ?? [];
    if (!name) throw new Error(`Not an operating system id: ${osId} (eg windows-11, mac-os-15)`);
    return `~ chrome >= ${chromeMajor} & chrome < ${chromeMajor + 1} & ${name === 'mac-os' ? 'mac' : 'windows'} = ${version.replace(/-/g, '.')}`;
  };

  let selectors = [args.selector];
  if (args.os === 'all') {
    const DataLoader = req('@stag-org/default-browser-emulator/lib/DataLoader').default;
    const BrowserEngineOptions = req(
      '@stag-org/default-browser-emulator/lib/BrowserEngineOptions',
    ).default;
    const UserAgentOptions = req('@stag-org/default-browser-emulator/lib/UserAgentOptions').default;
    const dataLoader = new DataLoader();
    const userAgentOptions = new UserAgentOptions(
      dataLoader,
      new BrowserEngineOptions(dataLoader, process.env.ULX_DEFAULT_BROWSER_ID),
    );
    const ids = [
      ...new Set(
        userAgentOptions.installedOptions
          .filter(x => x.browserId === defaultBrowserEngine.id)
          .map(x => x.operatingSystemId),
      ),
    ].sort();
    selectors = ids.map(selectorFor);
  } else if (args.os) {
    selectors = [selectorFor(args.os)];
  }
  if (args.raw) selectors = [null];

  // the local page, unless a url was given
  const requests = {};
  let server;
  let baseUrl;
  if (!args.url) {
    const certs = path.join(__dirname, '../agent/testing/certs');
    server = https.createServer(
      {
        key: fs.readFileSync(path.join(certs, 'key.pem')),
        cert: fs.readFileSync(path.join(certs, 'cert.pem')),
      },
      collector.createCollectorRequestHandler(requests),
    );
    await new Promise(resolve => server.listen(0, resolve));
    baseUrl = `https://localhost:${server.address().port}`;
  }

  const pool = args.raw
    ? new Pool({ defaultBrowserEngine: BrowserEmulator.default(), plugins: [] })
    : new Pool({ plugins: [BrowserEmulator] });
  await pool.start();

  const output = [];
  let id = 0;
  try {
    for (const selector of selectors) {
      id += 1;
      const agent = pool.createAgent({
        customEmulatorConfig: selector ? { userAgentSelector: selector } : undefined,
        upstreamProxyUrl: args.proxy ?? undefined,
      });
      try {
        const page = await agent.newPage();
        let script;
        if (args.url) {
          await page.goto(args.url);
          script = collector.collectSurfacesScript({
            readSurfaceSource: collector.readSurface.toString(),
            iframeUrl: 'about:blank',
            workerSource: collector.workerScript(args.headers ?? undefined),
            headersUrl: args.headers ?? undefined,
          });
        } else {
          await page.goto(`${baseUrl}/coherence/page?id=${id}`);
          script = collector.collectorPageScript(id);
        }
        await page.waitForLoad(LoadStatus.DomContentLoaded);
        const collected = await page.evaluate(script);
        collected.headers = toHeaderPairs(collected.headers);
        if (collected.worker) collected.worker.headers = toHeaderPairs(collected.worker.headers);
        const headerSets = collector.collectedHeaderSets(
          collected,
          args.url ? undefined : requests,
          id,
        );
        const profile = agent.emulationProfile;
        const title = args.raw
          ? 'unmodified Chrome (no emulator)'
          : `${profile.userAgentOption?.operatingSystemCleanName} ${Object.values(
              profile.userAgentOption?.operatingSystemVersion ?? {},
            )
              .filter(Boolean)
              .join('.')}, Chrome ${profile.userAgentOption?.browserVersion?.major}`;
        if (args.json) {
          output.push({
            title,
            userAgentOption: profile.userAgentOption,
            deviceProfile: profile.deviceProfile,
            collected,
            headerSets,
          });
        } else {
          console.log(`\n=== ${title}\n`);
          console.log(collector.formatIdentityTable(collected, headerSets, args.all));
        }
      } finally {
        await agent.close();
      }
    }
  } finally {
    await pool.close();
    server?.close();
  }
  if (args.json) console.log(JSON.stringify(output, null, 2));
}

main().then(
  () => process.exit(0),
  error => {
    console.error(error);
    process.exit(1);
  },
);
