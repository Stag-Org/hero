import * as Path from 'path';
import * as vm from 'vm';
import codecPageScript from '../plugins/browser-codecs/codecPageScript';
import DomEnvironmentPlugin from '../plugins/browser-dom-environment';
import { loadServiceWorker } from '../plugins/browser-dom-environment/lib/serviceWorkerScripts';
import { sharedWorkerScript } from '../plugins/browser-dom-environment/lib/sharedWorkerScripts';
import HttpUaHintsPlugin from '../plugins/http-ua-hints';
import uaPageScript from '../plugins/http-ua-hints/uaPageScript';

const pluginsDir = Path.resolve(__dirname, '../plugins');

test('the codecs page saves when the browser has no WebRTC codecs for a kind', async () => {
  const page = createPage({
    RTCRtpSender: {
      getCapabilities: (kind: string) =>
        kind === 'audio' ? null : { codecs: [{ mimeType: 'video/VP8' }] },
    },
  });
  page.run(codecPageScript(createContext('1')));
  await withTimeout(page.ready());
  expect(page.requests.map(x => x.path)).toEqual(['/save']);
  expect(page.requests[0].body).toMatchObject({
    webRtcAudioCodecs: [],
    webRtcVideoCodecs: [{ mimeType: 'video/VP8' }],
  });
});

test('the codecs page is ready, without a save, when reading the codecs throws', async () => {
  const page = createPage({
    RTCRtpSender: {
      getCapabilities() {
        throw new Error('no capabilities');
      },
    },
  });
  page.run(codecPageScript(createContext('1')));
  await withTimeout(page.ready());
  expect(page.requests).toEqual([]);
});

test('the service worker page is ready, and says so, when the worker does not register', async () => {
  const page = createPage({
    navigator: {
      serviceWorker: {
        register: () => Promise.reject(new Error('not allowed')),
        ready: new Promise(() => {}),
      },
    },
  });
  page.run(loadServiceWorker(createContext('1')));
  await withTimeout(page.ready());
  expect(page.requests).toMatchObject([
    { path: '/dump-failed', headers: { 'Page-Name': 'ServiceWorkerDom' } },
  ]);
});

test('a page that cannot make its dump ends the wait for it', async () => {
  const plugin = new DomEnvironmentPlugin(`${pluginsDir}/browser-dom-environment`) as any;
  const ctx = {
    url: new URL('https://example.test/?pageName=ServiceWorkerDom'),
    req: { headers: { 'page-name': 'ServiceWorkerDom' } },
    res: { end() {} },
    session: { id: '1' },
  };
  const wait = plugin.waitUntilFinished(ctx);
  plugin.routes.https['/dump-failed']?.handlerFn(ctx);
  await expect(withTimeout(wait)).rejects.toThrow('could not make its dump');
  expect(plugin.pendingByKey).toEqual({});
});

test("the shared worker's connect handler has the same source in every session", () => {
  const sources = ['1', '2'].map(sessionId => {
    let script: string;
    const res = { setHeader() {}, end: (x: string) => (script = x) };
    sharedWorkerScript({ ...createContext(sessionId), res });
    const scope = vm.createContext({});
    vm.runInContext(script, scope);
    return String(vm.runInContext('onconnect', scope));
  });
  expect(sources[0]).toContain('runAndSave');
  expect(sources[0]).toBe(sources[1]);
});

test('the client hints page is ready only after it saved that it has no hints', async () => {
  let answer: () => void;
  const answered = new Promise<void>(resolve => (answer = resolve));
  const page = createPage({ navigator: {} }, () => answered);
  page.run(uaPageScript(createContext('1')));
  await expectPending(page.ready());
  expect(page.requests).toMatchObject([{ path: '/save', body: null }]);
  answer();
  await withTimeout(page.ready());
});

test('the client hints page saves that it has no hints when the browser refuses them', async () => {
  const page = createPage({
    navigator: {
      userAgentData: { getHighEntropyValues: () => Promise.reject(new Error('refused')) },
    },
  });
  page.run(uaPageScript(createContext('1')));
  await withTimeout(page.ready());
  expect(page.requests).toMatchObject([{ path: '/save', body: null }]);
});

test("the client hints page waits for its requests and its iframe's save", async () => {
  const navigator = { userAgentData: { getHighEntropyValues: async () => ({ bitness: '64' }) } };
  const page = createPage({ navigator });
  const toParent: any[] = [];
  const iframe = createPage({
    navigator,
    parent: { postMessage: (data: any) => toParent.push(data) },
  });
  page.run(loadHintsPage('MainDomain', []));
  iframe.run(loadHintsPage('CrossDomain', []));
  await withTimeout(iframe.ready());

  await expectPending(page.ready());
  page.dispatch('load', {});
  await expectPending(page.ready());
  expect(toParent).toHaveLength(1);
  page.dispatch('message', { data: toParent[0] });
  await withTimeout(page.ready());
});

test('the client hints plugin saves the headers of its https page', () => {
  const saved: any[] = [];
  loadHintsPage('MainDomain', saved);
  expect(saved).toHaveLength(1);
  expect(saved[0].headers).toMatchObject([
    { protocol: 'https', pathname: '/', rawHeaders: [['sec-ch-ua-mobile', '?0']] },
  ]);
});

// the page (or, on the other domain, its iframe) as the plugin serves it over https, without Document's own script
function loadHintsPage(domainType: string, saved: any[]): string {
  const plugin = new HttpUaHintsPlugin(`${pluginsDir}/http-ua-hints`) as any;
  let html: string;
  plugin.routes.https[domainType === 'MainDomain' ? '/' : '/iframe'].handlerFn({
    ...createContext('1'),
    server: { protocol: 'https' },
    requestDetails: { domainType, resourceType: 'Document', method: 'GET' },
    req: { rawHeaders: ['sec-ch-ua-mobile', '?0'] },
    res: { setHeader() {}, end: (x: string) => (html = x) },
    session: {
      id: '1',
      getPluginProfileData: () => ({ headers: [] as any[] }),
      savePluginProfileData: (_plugin: any, data: any) => saved.push(data),
    },
  });
  return [...html.matchAll(/<script[^>]*>[\s\S]*?<\/script>/g)]
    .map(x => x[0])
    .filter(x => !x.includes('Promise.all(window.pageQueue)') && !x.includes('pageQueue = []'))
    .join('\n');
}

function createContext(sessionId: string): any {
  return {
    url: new URL(`https://example.test/?sessionId=${sessionId}`),
    buildUrl: (path: string) => `https://example.test${path}?sessionId=${sessionId}`,
  };
}

// A page's window, as far as the scripts use it. Its requests are answered once `answer` resolves.
function createPage(globals: any, answer: () => Promise<void> = async () => {}) {
  const requests: { path: string; headers: any; body: any }[] = [];
  const listeners: { [type: string]: ((event: any) => void)[] } = {};
  const window: any = {
    pageQueue: [],
    navigator: {},
    document: { createElement: () => ({ canPlayType: () => '' }) },
    console: { error() {}, log() {} },
    setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms).unref(),
    addEventListener(type: string, fn: (event: any) => void) {
      listeners[type] ??= [];
      listeners[type].push(fn);
    },
    async fetch(url: string, options: any) {
      const body = options.body === undefined ? undefined : JSON.parse(options.body);
      requests.push({ path: new URL(url).pathname, headers: options.headers, body });
      await answer();
    },
    ...globals,
  };
  window.window = window;
  window.self = window;
  window.parent ??= window;
  const scope = vm.createContext(window);
  return {
    requests,
    // as Document does: the page is ready once everything in its queue is
    ready: () => Promise.all(window.pageQueue),
    dispatch(type: string, event: any) {
      for (const listener of listeners[type] ?? []) listener(event);
    },
    run(html: string) {
      for (const [, script] of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) {
        vm.runInContext(script, scope);
      }
    },
  };
}

async function expectPending(promise: Promise<any>): Promise<void> {
  const isSettled = await Promise.race([
    promise.then(() => true),
    new Promise<boolean>(resolve => setTimeout(() => resolve(false), 50)),
  ]);
  expect(isSettled).toBe(false);
}

function withTimeout<T>(promise: Promise<T>): Promise<T> {
  let timeout: NodeJS.Timeout;
  return Promise.race([
    promise,
    new Promise<T>((_resolve, reject) => {
      timeout = setTimeout(() => reject(new Error('Still waiting')), 2e3);
    }),
  ]).finally(() => clearTimeout(timeout));
}
