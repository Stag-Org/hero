"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * Time and memory to load the same pages through the browser (hero.goto) and through hero.request in a
 * browserless session. Run after a build:
 * `ULX_MITM_ALLOW_INSECURE=true node build/end-to-end/benchmark/requestVsBrowser.js [pages]`
 * (the local server has a self-signed certificate).
 *
 * The pages come from a local HTTP/2 server, so the numbers measure Hero's own cost, not the network. Each page
 * has a stylesheet, a script and an image, which the browser loads and hero.request does not.
 */
const child_process_1 = require("child_process");
const http2 = require("http2");
const hero_core_1 = require("@stag-org/hero-core");
const hero_1 = require("@stag-org/hero");
const TransportBridge_1 = require("@stag-org/net/lib/TransportBridge");
// eslint-disable-next-line import/no-extraneous-dependencies
const hero_testing_1 = require("@stag-org/hero-testing");
const pageCount = Number(process.argv[2] ?? 100);
// each mode runs in its own process, so the browser run's memory doesn't count against the request run
const onlyMode = process.argv[3];
const paragraph = '<p>Lorem ipsum dolor sit amet, consectetur adipiscing elit. </p>'.repeat(400);
async function main() {
    if (!onlyMode) {
        const results = {};
        for (const mode of ['browser', 'request']) {
            const output = (0, child_process_1.execFileSync)(process.execPath, [__filename, String(pageCount), mode], {
                encoding: 'utf8',
                stdio: ['ignore', 'pipe', 'ignore'],
            });
            results[mode] = JSON.parse(output.slice(output.indexOf('{')));
        }
        // eslint-disable-next-line no-console
        console.log(JSON.stringify({
            pages: pageCount,
            node: process.version,
            platform: `${process.platform}-${process.arch}`,
            ...results,
        }, null, 2));
        return;
    }
    const server = http2.createSecureServer({ ...hero_testing_1.Helpers.sslCerts(), allowHTTP1: true }, (req, res) => {
        const path = req.url.split('?')[0];
        if (path === '/style.css') {
            res.setHeader('content-type', 'text/css');
            return res.end('body { font-family: sans-serif; }');
        }
        if (path === '/script.js') {
            res.setHeader('content-type', 'application/javascript');
            return res.end('document.title = "loaded";');
        }
        if (path === '/logo.png') {
            res.setHeader('content-type', 'image/png');
            return res.end(hero_testing_1.Helpers.getLogo());
        }
        res.setHeader('content-type', 'text/html');
        res.end(`<html><head><link rel="stylesheet" href="/style.css"><script src="/script.js"></script></head>` +
            `<body><img src="/logo.png">${paragraph}</body></html>`);
    });
    await new Promise(resolve => server.listen(0, resolve));
    const baseUrl = `https://localhost:${server.address().port}`;
    const core = new hero_core_1.default();
    const bridge = new TransportBridge_1.default();
    core.addConnection(bridge.transportToClient);
    const connectionToCore = new hero_1.ConnectionToHeroCore(bridge.transportToCore);
    const result = await measure(async () => {
        if (onlyMode === 'browser') {
            const hero = new hero_1.default({ connectionToCore });
            for (let i = 0; i < pageCount; i += 1) {
                await hero.goto(`${baseUrl}/page?${i}`);
                await hero.waitForLoad('DomContentLoaded');
            }
            await hero.close();
        }
        else {
            const hero = new hero_1.default({ connectionToCore, mode: 'browserless' });
            for (let i = 0; i < pageCount; i += 1) {
                const response = await hero.request(`${baseUrl}/page?${i}`);
                if (response.status !== 200)
                    throw new Error(`Status ${response.status}`);
            }
            await hero.close();
        }
    });
    // eslint-disable-next-line no-console
    console.log(JSON.stringify(result));
    await connectionToCore.disconnect();
    await core.close();
    server.close();
}
/** Wall time, and the peak resident memory of this process plus every process it started (Chrome). */
async function measure(fn) {
    let peak = processTreeRss();
    const sampler = setInterval(() => (peak = Math.max(peak, processTreeRss())), 100);
    const start = process.hrtime.bigint();
    try {
        await fn();
    }
    finally {
        clearInterval(sampler);
    }
    const seconds = Number(process.hrtime.bigint() - start) / 1e9;
    return { seconds: Math.round(seconds * 100) / 100, peakMemoryMb: Math.round(peak / 1024) };
}
function processTreeRss() {
    const lines = (0, child_process_1.execFileSync)('ps', ['-eo', 'pid=,ppid=,rss='], { encoding: 'utf8' })
        .trim()
        .split('\n');
    const children = new Map();
    const rssByPid = new Map();
    for (const line of lines) {
        const [pid, ppid, rss] = line.trim().split(/\s+/).map(Number);
        rssByPid.set(pid, rss);
        if (!children.has(ppid))
            children.set(ppid, []);
        children.get(ppid).push({ pid, rss });
    }
    let total = 0;
    const queue = [process.pid];
    while (queue.length) {
        const pid = queue.pop();
        total += rssByPid.get(pid) ?? 0;
        for (const child of children.get(pid) ?? [])
            queue.push(child.pid);
    }
    return total;
}
main().catch(error => {
    // eslint-disable-next-line no-console
    console.error(error);
    process.exit(1);
});
//# sourceMappingURL=requestVsBrowser.js.map