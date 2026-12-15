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
  // Error.prepareStackTrace calls for errors this page logged with console.info (Chrome formats logged errors only
  // when a CDP client has Runtime enabled)
  stackFormats: number;
  // the same, reported by the child frame and by a popup
  childStackFormats: number;
  popupStackFormats: number;
  childReported: boolean;
  popupReported: boolean;
  // reads of a getter on an object this page logged with console.log
  getterReads: number;
  // calls of console.debug and console.log, and of JSON.stringify, that the page did not make
  foreignConsoleCalls: number;
  foreignConsolePrefixes: string[];
  foreignStringifyCalls: number;
  // a closed shadow root seen from the document: composedPath must start at the host
  composedPath: { startsAtHost: boolean; length: number; expectedLength: number };
  // resource timing entries and service-worker fetch events for hero.localhost urls
  heroLocalhostResources: number;
  // origin and path only (the query holds a session key)
  heroLocalhostResourceUrls: string[];
  heroLocalhostServiceWorkerFetches: number;
  serviceWorkerControlled: boolean;
  // TypeError stacks from calling native getters and methods on the wrong object
  errorStacks: string[];
  webdriver: boolean;
  suspiciousGlobals: string[];
  documentOwnProperties: string[];
  windowChromeKeys: string[];
  mixedContentScriptRan: boolean;
  mediaDeviceLabels: string[];
  // innerWidth minus the root's clientWidth on a page taller than the window (0 when scrollbars take no space)
  scrollbarWidth: number;
  // the first mouse event: screenX/Y less clientX/Y, and the window values a page compares them with (#107)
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

// shared by the top page, the child frame and the popup. `role` is 'top', 'child' or 'popup'.
function probeScript(role: string): string {
  return `
(() => {
  const role = ${JSON.stringify(role)};
  const stringify = JSON.stringify;
  const state = {
    stackFormats: 0,
    childStackFormats: 0,
    popupStackFormats: 0,
    childReported: false,
    popupReported: false,
    getterReads: 0,
    foreignConsoleCalls: 0,
    foreignConsolePrefixes: [],
    foreignStringifyCalls: 0,
    composedPath: null,
    heroLocalhostResources: 0,
    heroLocalhostResourceUrls: [],
    heroLocalhostServiceWorkerFetches: 0,
    serviceWorkerControlled: false,
    errorStacks: [],
    webdriver: null,
    suspiciousGlobals: [],
    documentOwnProperties: [],
    windowChromeKeys: [],
    mixedContentScriptRan: false,
    mediaDeviceLabels: [],
    scrollbarWidth: null,
    mouseOffsets: null,
  };

  // 1. Chrome formats a logged error (and so runs Error.prepareStackTrace) only to send it to a CDP client.
  // Formatted like V8's default, so stacks captured below still show their frames.
  const logged = new WeakSet();
  Error.prepareStackTrace = (error, frames) => {
    if (logged.has(error)) state.stackFormats += 1;
    return [String(error), ...frames.map(frame => '    at ' + frame)].join('\\n');
  };
  const logError = () => {
    const error = new Error('logged by the page');
    logged.add(error);
    console.info(error);
  };
  logError();
  setInterval(logError, 200);

  // 5. a getter on a logged object: only something that previews console arguments reads it
  console.log({
    get probe() {
      state.getterReads += 1;
      return 1;
    },
  });

  // 3. from here on the page itself never calls console.debug, console.log or JSON.stringify
  for (const level of ['debug', 'log']) {
    const original = console[level];
    console[level] = function (...args) {
      state.foreignConsoleCalls += 1;
      state.foreignConsolePrefixes.push(String(args[0]).slice(0, 6));
      return original.apply(this, args);
    };
  }
  const originalStringify = JSON.stringify;
  JSON.stringify = function (...args) {
    state.foreignStringifyCalls += 1;
    return originalStringify.apply(this, args);
  };

  const save = () => {
    if (role !== 'top') {
      const target = role === 'child' ? parent : opener;
      if (target) target.postMessage({ leakProbe: role, stackFormats: state.stackFormats }, location.origin);
      return;
    }
    const heroLocalhostEntries = performance
      .getEntriesByType('resource')
      .filter(entry => entry.name.includes('hero.localhost'));
    state.heroLocalhostResources = heroLocalhostEntries.length;
    state.heroLocalhostResourceUrls = heroLocalhostEntries.map(entry => {
      const url = new URL(entry.name);
      return url.origin + url.pathname;
    });
    state.webdriver = navigator.webdriver;
    state.suspiciousGlobals = Object.getOwnPropertyNames(window).filter(name =>
      /^(\\$|__)|cdc_|hero|ulixee|unblocked|puppeteer|playwright|selenium|webdriver|domAutomation/i.test(name),
    );
    state.documentOwnProperties = Object.getOwnPropertyNames(document);
    state.windowChromeKeys = window.chrome ? Object.keys(window.chrome).sort() : [];
    state.mixedContentScriptRan = document.documentElement.dataset.mixedContentScript === 'ran';
    state.scrollbarWidth = innerWidth - document.documentElement.clientWidth;
    const out = document.getElementById('out');
    if (out) out.textContent = stringify(state);
  };
  setInterval(save, 100);

  if (role !== 'top') return;

  // 9. a mouse event's screen position less its page position is where the page is on the screen
  document.addEventListener(
    'mousemove',
    event => {
      state.mouseOffsets = {
        eventX: event.screenX - event.clientX,
        eventY: event.screenY - event.clientY,
        screenX,
        screenY,
        outerWidth,
        innerWidth,
        outerHeight,
        innerHeight,
      };
    },
    { once: true },
  );

  window.addEventListener('message', event => {
    if (event.origin !== location.origin || !event.data || !event.data.leakProbe) return;
    if (event.data.leakProbe === 'child') {
      state.childStackFormats = event.data.stackFormats;
      state.childReported = true;
    }
    if (event.data.leakProbe === 'popup') {
      state.popupStackFormats = event.data.stackFormats;
      state.popupReported = true;
    }
  });

  document.addEventListener('DOMContentLoaded', () => {
    // 2. a closed shadow root keeps its inner nodes out of composedPath() seen from outside
    const host = document.getElementById('host');
    const root = host.attachShadow({ mode: 'closed' });
    const inner = root.appendChild(document.createElement('span'));
    let path = [];
    document.addEventListener('leak-probe', event => {
      path = event.composedPath();
    });
    inner.dispatchEvent(new Event('leak-probe', { bubbles: true, composed: true }));
    let expectedLength = 1; // window
    for (let node = host; node; node = node.parentNode) expectedLength += 1;
    state.composedPath = { startsAtHost: path[0] === host, length: path.length, expectedLength };
    // 3. another closed shadow root, as a page builds one
    document.createElement('div').attachShadow({ mode: 'closed' });

    // 7. stacks of errors thrown by native getters and methods (some of which the emulator replaces)
    const capture = fn => {
      try {
        fn();
      } catch (error) {
        state.errorStacks.push(String(error.stack));
      }
    };
    capture(() => Object.getOwnPropertyDescriptor(Navigator.prototype, 'hardwareConcurrency').get.call({}));
    capture(() => Object.getOwnPropertyDescriptor(Navigator.prototype, 'deviceMemory').get.call({}));
    capture(() => Object.getOwnPropertyDescriptor(Navigator.prototype, 'platform').get.call({}));
    capture(() => WebGLRenderingContext.prototype.getParameter.call({}, 37445));

    // 8. labels of media devices, which a page sees without asking for permission
    navigator.mediaDevices
      .enumerateDevices()
      .then(devices => {
        state.mediaDeviceLabels = devices.map(device => device.label);
      })
      .catch(() => null);

    // a dedicated and a shared worker, so the agent attaches to worker targets
    new Worker('/leaks-worker.js');
    new SharedWorker('/leaks-worker.js?shared');

    document.getElementById('open-popup').addEventListener('click', () => {
      window.open('/leaks-frame?role=popup');
    });
  });

  // 4. a service worker sees every fetch its pages make
  navigator.serviceWorker.addEventListener('message', event => {
    if (event.data && event.data.heroLocalhostFetch) state.heroLocalhostServiceWorkerFetches += 1;
  });
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    state.serviceWorkerControlled = true;
    // something that makes the agent call back once the worker controls the page
    document.createElement('div').attachShadow({ mode: 'closed' });
  });
  navigator.serviceWorker.register('/leaks-sw.js').catch(() => null);
})();
`;
}

export function leakProbePage(options: { mixedContentScriptUrl?: string }): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Leak probes</title>
<script>${probeScript('top')}</script>
</head>
<body>
<div id="host"></div>
<button id="open-popup">Open a popup</button>
<iframe id="child" src="/leaks-frame?role=child" width="300" height="100"></iframe>
<pre id="out"></pre>
${options.mixedContentScriptUrl ? `<script src="${options.mixedContentScriptUrl}"></script>` : ''}
<iframe id="lazy" loading="lazy" src="/leaks-lazy-frame" style="display: block; margin-top: 30000px" width="300" height="100"></iframe>
</body>
</html>`;
}

export function leakProbeFrame(role: 'child' | 'popup'): string {
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>Leak probes (${role})</title><script>${probeScript(role)}</script></head>
<body><p>${role}</p></body>
</html>`;
}

export const leakProbeServiceWorker = `
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  if (!event.request.url.includes('hero.localhost')) return;
  event.waitUntil(
    self.clients.matchAll({ includeUncontrolled: true }).then(clients => {
      for (const client of clients) client.postMessage({ heroLocalhostFetch: true });
    }),
  );
});
`;

export const leakProbeWorker = `
if (typeof self.postMessage === 'function') self.postMessage('worker ran');
`;

// runs on an http page loaded by the https probe page: real Chrome blocks it as mixed content
export const mixedContentScript = `document.documentElement.dataset.mixedContentScript = 'ran';`;
