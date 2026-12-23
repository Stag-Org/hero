"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = domWaitUntilFinishedUrl;
// The page name each browser-dom-environment page saves its dump under (that plugin's PageNames), by page path
const pageNameByPath = {
    '': 'BrowserDom',
    'load-dedicated-worker': 'DedicatedWorkerDom',
    'load-shared-worker': 'SharedWorkerDom',
    'load-service-worker': 'ServiceWorkerDom',
    'load-iframe': 'IFrameDom',
    'load-iframe-sandbox': 'IFrameSandboxDom',
    'load-iframe-cross-domain': 'IFrameCrossDomainDom',
};
/**
 * The URL that answers once a browser-dom-environment page has saved its dump. It waits on the page's own name: the
 * worker and iframe pages save under theirs, so waiting on the window's let the browser close before a worker had
 * saved, and local DOM profiles had no worker dumps (#271).
 */
function domWaitUntilFinishedUrl(pageUrl) {
    const url = new URL(pageUrl);
    const match = url.pathname.match(/^(.*\/browser-dom-environment)\/([^/]*)$/);
    if (!match)
        throw new Error(`Not a browser-dom-environment page: ${pageUrl}`);
    const pageName = pageNameByPath[match[2]];
    if (!pageName)
        throw new Error(`Unknown browser-dom-environment page: ${pageUrl}`);
    url.pathname = `${match[1]}/wait-until-finished`;
    url.searchParams.set('pageName', pageName);
    return url.href;
}
//# sourceMappingURL=domWaitUntilFinishedUrl.js.map