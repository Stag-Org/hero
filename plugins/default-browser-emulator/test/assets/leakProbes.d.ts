/**
 * A page that sets traps for automation traces and keeps what it caught in #out, as JSON (see ILeakProbeState).
 * Used by end-to-end/test/stealthLeaks.test.ts (issue #37).
 *
 * Each probe is page code doing what a bot detector does: set a trap, let the page run, count what happened. The
 * page saves its state every 100 ms with the original JSON.stringify, so the test reads it through Hero's isolated
 * world (#out's textContent) and never needs a main-world evaluation that would itself disturb the probes.
 *
 * Child frames and popups load the same probe script and send their counters to the top page with postMessage.
 */
export interface ILeakProbeState {
    stackFormats: number;
    childStackFormats: number;
    popupStackFormats: number;
    childReported: boolean;
    popupReported: boolean;
    getterReads: number;
    foreignConsoleCalls: number;
    foreignConsolePrefixes: string[];
    foreignStringifyCalls: number;
    composedPath: {
        startsAtHost: boolean;
        length: number;
        expectedLength: number;
    };
    heroLocalhostResources: number;
    heroLocalhostResourceUrls: string[];
    heroLocalhostServiceWorkerFetches: number;
    serviceWorkerControlled: boolean;
    errorStacks: string[];
    webdriver: boolean;
    suspiciousGlobals: string[];
    documentOwnProperties: string[];
    windowChromeKeys: string[];
    mixedContentScriptRan: boolean;
    mediaDeviceLabels: string[];
    scrollbarWidth: number;
    mouseOffsets: {
        eventX: number;
        eventY: number;
        screenX: number;
        screenY: number;
        outerWidth: number;
        innerWidth: number;
        outerHeight: number;
        innerHeight: number;
    } | null;
}
export declare function leakProbePage(options: {
    mixedContentScriptUrl?: string;
}): string;
export declare function leakProbeFrame(role: 'child' | 'popup'): string;
export declare const leakProbeServiceWorker = "\nself.addEventListener('install', () => self.skipWaiting());\nself.addEventListener('activate', event => event.waitUntil(self.clients.claim()));\nself.addEventListener('fetch', event => {\n  if (!event.request.url.includes('hero.localhost')) return;\n  event.waitUntil(\n    self.clients.matchAll({ includeUncontrolled: true }).then(clients => {\n      for (const client of clients) client.postMessage({ heroLocalhostFetch: true });\n    }),\n  );\n});\n";
export declare const leakProbeWorker = "\nif (typeof self.postMessage === 'function') self.postMessage('worker ran');\n";
export declare const mixedContentScript = "document.documentElement.dataset.mixedContentScript = 'ran';";
