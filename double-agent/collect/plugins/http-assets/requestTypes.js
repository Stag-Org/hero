"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.requestTypes = void 0;
exports.sendRequestType = sendRequestType;
exports.requestTypesPage = requestTypesPage;
exports.sendEarlyHintsPage = sendEarlyHintsPage;
exports.reloadPage = reloadPage;
exports.backForwardPage = backForwardPage;
exports.backPage = backPage;
exports.formPage = formPage;
exports.formTargetPage = formTargetPage;
const Document_1 = require("@double-agent/collect/lib/Document");
const ResourceType_1 = require("@double-agent/collect/interfaces/ResourceType");
/**
 * Pages that make the kinds of request a plain page of assets doesn't: requests from scripts (beacons, keepalive
 * fetches, EventSource), resource hints and speculation rules, worker and service-worker scripts and what a worker
 * fetches, compression dictionaries, 103 Early Hints, the favicon, and navigations other than a plain load (a form
 * GET, a reload, back/forward, a download).
 *
 * Each request is saved with its own resource type, so the header order, capitalization and default-value checks
 * compare it only with the same kind of request in the reference.
 */
const scriptPaths = new Set([
    '/rt/preload.js',
    '/rt/module.js',
    '/rt/worker.js',
    '/rt/sw.js',
    '/rt/early-hint.js',
]);
// what each request path is, and what's sent back
exports.requestTypes = {
    '/rt/preload.js': { type: ResourceType_1.default.Preload, contentType: 'application/javascript' },
    '/rt/module.js': { type: ResourceType_1.default.ModulePreload, contentType: 'application/javascript' },
    '/rt/prefetch.txt': { type: ResourceType_1.default.Prefetch, contentType: 'text/plain' },
    '/rt/speculation-prefetch': { type: ResourceType_1.default.SpeculationPrefetch, contentType: 'text/html' },
    '/rt/speculation-prerender': {
        type: ResourceType_1.default.SpeculationPrerender,
        contentType: 'text/html',
    },
    '/rt/keepalive': { type: ResourceType_1.default.KeepaliveFetch, contentType: 'text/plain' },
    '/rt/beacon': { type: ResourceType_1.default.Beacon, contentType: 'text/plain' },
    '/rt/events': { type: ResourceType_1.default.EventSource, contentType: 'text/event-stream' },
    '/rt/worker.js': { type: ResourceType_1.default.WorkerScript, contentType: 'application/javascript' },
    '/rt/worker-fetch': { type: ResourceType_1.default.WorkerFetch, contentType: 'text/plain' },
    '/rt/sw.js': { type: ResourceType_1.default.ServiceWorkerScript, contentType: 'application/javascript' },
    '/rt/dictionary.txt': { type: ResourceType_1.default.Fetch, contentType: 'text/plain' },
    '/rt/dictionary-use.txt': { type: ResourceType_1.default.DictionaryFetch, contentType: 'text/plain' },
    '/rt/icon.png': { type: ResourceType_1.default.Favicon, contentType: 'image/png' },
    '/rt/download.bin': { type: ResourceType_1.default.Download, contentType: 'application/octet-stream' },
    '/rt/early-hint.js': { type: ResourceType_1.default.EarlyHint, contentType: 'application/javascript' },
};
function sendRequestType(ctx, pathname, icon) {
    const { contentType } = exports.requestTypes[pathname];
    const headers = { 'Content-Type': contentType };
    let body = '';
    if (pathname === '/rt/events') {
        ctx.res.writeHead(200, { ...headers, 'Cache-Control': 'no-store' });
        ctx.res.end('data: done\n\n');
        return;
    }
    if (pathname === '/rt/dictionary.txt') {
        // Chrome stores this as a compression dictionary for later requests to matching paths, and says so in the
        // Available-Dictionary header of /rt/dictionary-use.txt
        headers['Use-As-Dictionary'] =
            `match="${ctx.url.pathname.replace('dictionary.txt', 'dictionary-use*')}"`;
        headers['Cache-Control'] = 'max-age=3600';
        body = 'dictionary '.repeat(20);
    }
    if (pathname === '/rt/worker.js') {
        body = `fetch(${JSON.stringify(ctx.buildUrl('/rt/worker-fetch'))}).then(() => postMessage('done'), () => postMessage('done'));`;
    }
    if (pathname === '/rt/sw.js') {
        body = `self.addEventListener('install', () => self.skipWaiting());`;
    }
    if (pathname === '/rt/download.bin') {
        headers['Content-Disposition'] = 'attachment; filename="double-agent.bin"';
        body = Buffer.alloc(16);
    }
    if (pathname === '/rt/icon.png')
        body = icon;
    if (pathname.startsWith('/rt/speculation-'))
        body = '<!DOCTYPE html><html><body>Speculation</body></html>';
    if (scriptPaths.has(pathname) && !body)
        body = 'export default 1;';
    ctx.res.writeHead(200, headers);
    ctx.res.end(body);
}
/**
 * The page that makes the script-driven requests. It's ready once they have all been sent (or failed): a few seconds,
 * because prefetches and prerenders start when the browser decides to.
 */
function requestTypesPage(ctx) {
    const document = new Document_1.default(ctx);
    const url = (path) => JSON.stringify(ctx.buildUrl(path));
    document.injectHeadTag(`<link rel="icon" href=${url('/rt/icon.png')} />`);
    document.injectHeadTag(`<link rel="preload" as="script" href=${url('/rt/preload.js')} />`);
    document.injectHeadTag(`<link rel="modulepreload" href=${url('/rt/module.js')} />`);
    document.injectHeadTag(`<link rel="prefetch" href=${url('/rt/prefetch.txt')} />`);
    document.injectHeadTag(`<script type="speculationrules">${JSON.stringify({
        prefetch: [{ source: 'list', urls: [ctx.buildUrl('/rt/speculation-prefetch')] }],
        prerender: [{ source: 'list', urls: [ctx.buildUrl('/rt/speculation-prerender')] }],
    })}</script>`);
    document.injectBodyTag(`<script type="text/javascript">
(function requestTypes() {
  const settle = promise => Promise.race([promise, new Promise(resolve => setTimeout(resolve, 5e3))]).catch(() => null);
  window.pageQueue.push(new Promise(resolve => setTimeout(resolve, 3e3)));
  window.pageQueue.push(settle(fetch(${url('/rt/keepalive')}, { keepalive: true })));
  navigator.sendBeacon(${url('/rt/beacon')}, 'beacon');
  window.pageQueue.push(settle(new Promise(resolve => {
    const events = new EventSource(${url('/rt/events')});
    events.onmessage = () => { events.close(); resolve(); };
    events.onerror = () => { events.close(); resolve(); };
  })));
  window.pageQueue.push(settle(new Promise(resolve => {
    const worker = new Worker(${url('/rt/worker.js')});
    worker.onmessage = () => { worker.terminate(); resolve(); };
    worker.onerror = resolve;
  })));
  if (navigator.serviceWorker) {
    const scope = new URL('./', new URL(${url('/rt/sw.js')})).pathname;
    window.pageQueue.push(settle(navigator.serviceWorker.register(${url('/rt/sw.js')}, { scope })
      .then(registration => registration.unregister())));
  }
  window.pageQueue.push(settle(fetch(${url('/rt/dictionary.txt')})
    .then(response => response.text())
    .then(() => new Promise(resolve => setTimeout(resolve, 500)))
    .then(() => fetch(${url('/rt/dictionary-use.txt')}))));
  const download = document.createElement('a');
  download.href = ${url('/rt/download.bin')};
  download.download = 'double-agent.bin';
  document.body.appendChild(download);
  download.click();
})();
</script>`);
    return document.html;
}
/**
 * 103 Early Hints: before the page, the server asks the browser to preload a script the page itself never loads.
 * Chrome acts on early hints for navigations over HTTP/2 and later only.
 */
function sendEarlyHintsPage(ctx) {
    const earlyHintUrl = new URL(ctx.buildUrl('/rt/early-hint.js'));
    const res = ctx.res;
    res.writeEarlyHints?.({
        link: `<${earlyHintUrl.pathname}${earlyHintUrl.search}>; rel=preload; as=script`,
    });
    const document = new Document_1.default(ctx);
    document.injectBodyTag(`<script>window.pageQueue.push(new Promise(resolve => setTimeout(resolve, 1e3)));</script>`);
    ctx.res.writeHead(200, { 'Content-Type': 'text/html' });
    ctx.res.end(document.html);
}
/**
 * A page loaded, then reloaded by its own script: the second request is the reload.
 */
function reloadPage(ctx) {
    const document = new Document_1.default(ctx);
    document.injectHeadTag(`<script>
if (!sessionStorage.getItem('double-agent-reloaded')) {
  sessionStorage.setItem('double-agent-reloaded', '1');
  location.reload();
}
</script>`);
    return document.html;
}
/**
 * A page that goes forward to another, which goes back: the second request for this page is the back navigation
 * (unless the browser restores it from its back/forward cache, which sends no request).
 */
function backForwardPage(ctx) {
    const document = new Document_1.default(ctx);
    document.injectHeadTag(`<script>
if (!sessionStorage.getItem('double-agent-went-forward')) {
  sessionStorage.setItem('double-agent-went-forward', '1');
  window.pageQueue.push(new Promise(() => null));
  setTimeout(() => { location.href = ${JSON.stringify(ctx.buildUrl('/rt/back'))}; }, 100);
}
// restored from the back/forward cache: the page is as it was left, waiting
window.addEventListener('pageshow', event => {
  if (event.persisted) document.body.classList.add('${Document_1.default.waitForElementSelector.split('.').pop()}');
});
</script>`);
    return document.html;
}
function backPage() {
    return '<!DOCTYPE html><html><body>Back<script>setTimeout(() => history.back(), 100);</script></body></html>';
}
/**
 * A form whose submit button is the "next page" element: the runner clicks it, and the browser navigates to the next
 * page with a form GET. The next page's address carries its query string in hidden fields, plus "submitted".
 */
function formPage(ctx) {
    const next = new URL(ctx.nextPageLink);
    const fields = [...next.searchParams.entries()]
        .map(([name, value]) => `<input type="hidden" name="${name}" value="${value}" />`)
        .join('');
    const document = new Document_1.default(ctx);
    document.injectBodyTag(`<form method="GET" action="${next.origin}${next.pathname}">
  ${fields}
  <input type="hidden" name="submitted" value="1" />
  <button type="submit" id="${document.clickElementId}">Next</button>
</form>`);
    return document.html;
}
function formTargetPage(ctx) {
    return new Document_1.default(ctx).html;
}
//# sourceMappingURL=requestTypes.js.map