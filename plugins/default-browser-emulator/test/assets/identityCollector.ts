/* eslint-disable no-restricted-globals,prefer-rest-params */
/**
 * Reads what a website can learn about the device from one JavaScript "surface": a page, an iframe or a
 * worker. The coherence test (../coherence.test.ts) and the manual script (v26/coherence.cjs) inject these
 * functions into a browser with Function.prototype.toString, so each must be self-contained: no imports,
 * no references to anything outside its own body.
 */

export type ISurfaceName = 'page' | 'iframe' | 'worker';

export interface IWebGlReading {
  // the values a site reads BEFORE asking for WEBGL_debug_renderer_info (Chrome returns null)
  unmaskedBeforeExtension: { vendor: string; renderer: string };
  // read in a second context after the first one enabled WEBGL_debug_renderer_info (Chrome returns null)
  unmaskedInOtherContext: { vendor: string; renderer: string } | null;
  unmaskedVendor: string;
  unmaskedRenderer: string;
  parameters: Record<string, any>;
  extensions: string[];
  shaderPrecision: Record<string, [number, number, number]>;
  contextAttributes: Record<string, any>;
}

export interface ISurfaceReading {
  surface: ISurfaceName;
  userAgent: string;
  appVersion: string;
  platform: string;
  language: string;
  languages: string[];
  userAgentData:
    | {
        brands: { brand: string; version: string }[];
        mobile: boolean;
        platform: string;
        // getHighEntropyValues() with every hint a site can ask for, and with none
        highEntropy: Record<string, any>;
        highEntropyKeys?: string[];
        highEntropyWithNoHintsKeys?: string[];
      }
    | undefined;
  hardware: {
    hardwareConcurrency: number;
    deviceMemory: number;
    jsHeapSizeLimit: number;
    storageQuota: number;
  };
  screen?: {
    width: number;
    height: number;
    availWidth: number;
    availHeight: number;
    availLeft: number;
    availTop: number;
    colorDepth: number;
    pixelDepth: number;
    devicePixelRatio: number;
    innerWidth: number;
    innerHeight: number;
    outerWidth: number;
    outerHeight: number;
    screenX: number;
    screenY: number;
  };
  time: {
    timeZone: string;
    locale: string;
    offset: number;
    // the offset Intl computes for timeZone at the same moment, in minutes (same sign as getTimezoneOffset)
    offsetOfTimeZone: number | undefined;
    dateString: string;
  };
  webgl: IWebGlReading | { error: string };
  webgl2: IWebGlReading | { error: string };
  webgpu: { hasGpu: boolean; adapter: null | Record<string, any>; error?: string };
  errors: string[];
}

export type IHeaderPairs = [name: string, value: string][];

export interface ICollectedSurfaces {
  page: ISurfaceReading;
  iframe?: ISurfaceReading;
  worker?: ISurfaceReading & { headers?: IHeaderPairs };
  // the headers of a fetch from the page
  headers?: IHeaderPairs;
  errors: string[];
}

/**
 * Runs in a window or a worker. Returns everything in ISurfaceReading.
 */
export async function readSurface(): Promise<ISurfaceReading> {
  const scope = self as any;
  const errors: string[] = [];
  const isWorker =
    typeof scope.WorkerGlobalScope !== 'undefined' && scope instanceof scope.WorkerGlobalScope;
  let surface: ISurfaceName = 'page';
  if (isWorker) surface = 'worker';
  else if (scope.top !== scope) surface = 'iframe';

  async function attempt<T>(name: string, fn: () => T | Promise<T>): Promise<T | undefined> {
    try {
      return await fn();
    } catch (error) {
      errors.push(`${name}: ${String((error as Error)?.message ?? error)}`);
      return undefined;
    }
  }

  function withTimeout<T>(promise: Promise<T>, ms: number, name: string): Promise<T> {
    return Promise.race([
      promise,
      new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`${name} timed out`)), ms)),
    ]);
  }

  const nav = scope.navigator;
  const hints = [
    'architecture',
    'bitness',
    'formFactors',
    'fullVersionList',
    'model',
    'platformVersion',
    'uaFullVersion',
    'wow64',
  ];
  const uaData = nav.userAgentData;
  const highEntropy = uaData
    ? await attempt('getHighEntropyValues', () => uaData.getHighEntropyValues(hints))
    : undefined;
  const highEntropyNoHints = uaData
    ? await attempt('getHighEntropyValues([])', () => uaData.getHighEntropyValues([]))
    : undefined;

  const storageQuota = await attempt('storage.estimate', async () => {
    if (!nav.storage?.estimate) return undefined;
    const estimate = await nav.storage.estimate();
    return estimate.quota;
  });

  let screenReading: ISurfaceReading['screen'];
  if (!isWorker) {
    const s = scope.screen;
    screenReading = {
      width: s.width,
      height: s.height,
      availWidth: s.availWidth,
      availHeight: s.availHeight,
      availLeft: s.availLeft,
      availTop: s.availTop,
      colorDepth: s.colorDepth,
      pixelDepth: s.pixelDepth,
      devicePixelRatio: scope.devicePixelRatio,
      innerWidth: scope.innerWidth,
      innerHeight: scope.innerHeight,
      outerWidth: scope.outerWidth,
      outerHeight: scope.outerHeight,
      screenX: scope.screenX,
      screenY: scope.screenY,
    };
  }

  const now = new Date();
  const resolvedOptions = Intl.DateTimeFormat().resolvedOptions();
  const offsetOfTimeZone = await attempt('offsetOfTimeZone', () => {
    const name = new Intl.DateTimeFormat('en-US', {
      timeZone: resolvedOptions.timeZone,
      timeZoneName: 'longOffset',
    })
      .formatToParts(now)
      .find(x => x.type === 'timeZoneName')!.value;
    // "GMT", "GMT+05:30", "GMT-08:00"
    const match = name.match(/GMT([+-])(\d{2}):(\d{2})/);
    if (!match) return 0;
    const minutes = Number(match[2]) * 60 + Number(match[3]);
    // getTimezoneOffset is positive west of UTC
    return match[1] === '+' ? -minutes : minutes;
  });

  function readWebGl(type: 'webgl' | 'webgl2'): IWebGlReading | { error: string } {
    let canvas: any;
    if (isWorker) canvas = new scope.OffscreenCanvas(64, 64);
    else canvas = scope.document.createElement('canvas');
    const gl = canvas.getContext(type);
    if (!gl) return { error: `no ${type} context` };

    const debugParams = { vendor: 37445, renderer: 37446 };
    const unmaskedBeforeExtension = {
      vendor: gl.getParameter(debugParams.vendor),
      renderer: gl.getParameter(debugParams.renderer),
    };
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    const unmaskedVendor = debugInfo ? gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL) : null;
    const unmaskedRenderer = debugInfo ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) : null;

    const parameterNames = [
      'VENDOR',
      'RENDERER',
      'VERSION',
      'SHADING_LANGUAGE_VERSION',
      'ALIASED_LINE_WIDTH_RANGE',
      'ALIASED_POINT_SIZE_RANGE',
      'MAX_COMBINED_TEXTURE_IMAGE_UNITS',
      'MAX_CUBE_MAP_TEXTURE_SIZE',
      'MAX_FRAGMENT_UNIFORM_VECTORS',
      'MAX_RENDERBUFFER_SIZE',
      'MAX_TEXTURE_IMAGE_UNITS',
      'MAX_TEXTURE_SIZE',
      'MAX_VARYING_VECTORS',
      'MAX_VERTEX_ATTRIBS',
      'MAX_VERTEX_TEXTURE_IMAGE_UNITS',
      'MAX_VERTEX_UNIFORM_VECTORS',
      'MAX_VIEWPORT_DIMS',
      'RED_BITS',
      'GREEN_BITS',
      'BLUE_BITS',
      'ALPHA_BITS',
      'DEPTH_BITS',
      'STENCIL_BITS',
      'SUBPIXEL_BITS',
      'SAMPLES',
      'SAMPLE_BUFFERS',
    ];
    if (type === 'webgl2') {
      parameterNames.push(
        'MAX_3D_TEXTURE_SIZE',
        'MAX_ARRAY_TEXTURE_LAYERS',
        'MAX_COLOR_ATTACHMENTS',
        'MAX_COMBINED_FRAGMENT_UNIFORM_COMPONENTS',
        'MAX_COMBINED_UNIFORM_BLOCKS',
        'MAX_COMBINED_VERTEX_UNIFORM_COMPONENTS',
        'MAX_DRAW_BUFFERS',
        'MAX_ELEMENT_INDEX',
        'MAX_ELEMENTS_INDICES',
        'MAX_ELEMENTS_VERTICES',
        'MAX_FRAGMENT_INPUT_COMPONENTS',
        'MAX_FRAGMENT_UNIFORM_BLOCKS',
        'MAX_FRAGMENT_UNIFORM_COMPONENTS',
        'MAX_PROGRAM_TEXEL_OFFSET',
        'MAX_SAMPLES',
        'MAX_SERVER_WAIT_TIMEOUT',
        'MAX_TEXTURE_LOD_BIAS',
        'MAX_TRANSFORM_FEEDBACK_INTERLEAVED_COMPONENTS',
        'MAX_TRANSFORM_FEEDBACK_SEPARATE_ATTRIBS',
        'MAX_TRANSFORM_FEEDBACK_SEPARATE_COMPONENTS',
        'MAX_UNIFORM_BLOCK_SIZE',
        'MAX_UNIFORM_BUFFER_BINDINGS',
        'MAX_VARYING_COMPONENTS',
        'MAX_VERTEX_OUTPUT_COMPONENTS',
        'MAX_VERTEX_UNIFORM_BLOCKS',
        'MAX_VERTEX_UNIFORM_COMPONENTS',
        'MIN_PROGRAM_TEXEL_OFFSET',
        'UNIFORM_BUFFER_OFFSET_ALIGNMENT',
      );
    }
    const parameters: Record<string, any> = {};
    for (const name of parameterNames) {
      const value = gl.getParameter(gl[name]);
      // typed arrays (eg, MAX_VIEWPORT_DIMS) become plain arrays so they survive JSON
      parameters[name] = ArrayBuffer.isView(value) ? Array.from(value as any) : value;
    }
    const anisotropic = gl.getExtension('EXT_texture_filter_anisotropic');
    if (anisotropic) {
      parameters.MAX_TEXTURE_MAX_ANISOTROPY_EXT = gl.getParameter(
        anisotropic.MAX_TEXTURE_MAX_ANISOTROPY_EXT,
      );
    }

    const shaderPrecision: Record<string, [number, number, number]> = {};
    for (const shader of ['VERTEX_SHADER', 'FRAGMENT_SHADER']) {
      for (const precision of [
        'LOW_FLOAT',
        'MEDIUM_FLOAT',
        'HIGH_FLOAT',
        'LOW_INT',
        'MEDIUM_INT',
        'HIGH_INT',
      ]) {
        const format = gl.getShaderPrecisionFormat(gl[shader], gl[precision]);
        shaderPrecision[`${shader}.${precision}`] = [
          format.rangeMin,
          format.rangeMax,
          format.precision,
        ];
      }
    }

    const contextAttributes = { ...gl.getContextAttributes() };
    // the extension is turned on per context: another context still answers null
    const otherCanvas = isWorker
      ? new scope.OffscreenCanvas(64, 64)
      : scope.document.createElement('canvas');
    const otherContext = otherCanvas.getContext(type);
    const unmaskedInOtherContext = otherContext
      ? {
          vendor: otherContext.getParameter(debugParams.vendor),
          renderer: otherContext.getParameter(debugParams.renderer),
        }
      : null;
    return {
      unmaskedBeforeExtension,
      unmaskedInOtherContext,
      unmaskedVendor,
      unmaskedRenderer,
      parameters,
      extensions: (gl.getSupportedExtensions() ?? []).slice().sort(),
      shaderPrecision,
      contextAttributes,
    };
  }

  const webgl = (await attempt('webgl', () => readWebGl('webgl'))) ?? {
    error: errors[errors.length - 1],
  };
  const webgl2 = (await attempt('webgl2', () => readWebGl('webgl2'))) ?? {
    error: errors[errors.length - 1],
  };

  const webgpu: ISurfaceReading['webgpu'] = { hasGpu: !!nav.gpu, adapter: null };
  if (nav.gpu) {
    try {
      const adapter = await withTimeout<any>(nav.gpu.requestAdapter(), 5e3, 'requestAdapter');
      if (adapter) {
        const info = adapter.info ?? {};
        webgpu.adapter = {
          vendor: info.vendor,
          architecture: info.architecture,
          device: info.device,
          description: info.description,
          isFallbackAdapter: adapter.isFallbackAdapter ?? info.isFallbackAdapter,
          features: Array.from(adapter.features ?? []).sort(),
        };
      }
    } catch (error) {
      webgpu.error = String((error as Error)?.message ?? error);
    }
  }

  return {
    surface,
    userAgent: nav.userAgent,
    appVersion: nav.appVersion,
    platform: nav.platform,
    language: nav.language,
    languages: Array.from(nav.languages ?? []),
    userAgentData: uaData
      ? {
          brands: uaData.brands.map((x: any) => ({ brand: x.brand, version: x.version })),
          mobile: uaData.mobile,
          platform: uaData.platform,
          highEntropy,
          highEntropyKeys: highEntropy ? Object.keys(highEntropy) : undefined,
          highEntropyWithNoHintsKeys: highEntropyNoHints
            ? Object.keys(highEntropyNoHints)
            : undefined,
        }
      : undefined,
    hardware: {
      hardwareConcurrency: nav.hardwareConcurrency,
      deviceMemory: nav.deviceMemory,
      jsHeapSizeLimit: scope.performance?.memory?.jsHeapSizeLimit,
      storageQuota,
    },
    screen: screenReading,
    time: {
      timeZone: resolvedOptions.timeZone,
      locale: resolvedOptions.locale,
      offset: now.getTimezoneOffset(),
      offsetOfTimeZone,
      dateString: now.toString(),
    },
    webgl,
    webgl2,
    webgpu,
    errors,
  };
}

/**
 * Runs in a page. Reads the page, then a same-origin iframe loaded from iframeUrl, then a dedicated worker
 * started from workerUrl (which must call readSurface and post the result), and fetches headersUrl from the
 * page so the request headers a server receives come back too. Any of the urls may be left out.
 */
export async function collectSurfaces(options: {
  readSurfaceSource: string;
  // readSurface itself, so the page needs no eval (which a Content-Security-Policy can forbid)
  read?: () => Promise<ISurfaceReading>;
  iframeUrl?: string;
  workerUrl?: string;
  // used instead of workerUrl when that is not given: the worker runs from a blob: url
  workerSource?: string;
  headersUrl?: string;
  timeoutMs?: number;
}): Promise<ICollectedSurfaces> {
  const scope = self as any;
  const timeoutMs = options.timeoutMs ?? 20e3;
  const errors: string[] = [];
  const read =
    options.read ??
    // eslint-disable-next-line no-new-func
    (new Function(`return (${options.readSurfaceSource})()`) as () => Promise<ISurfaceReading>);

  function withTimeout<T>(promise: Promise<T>, name: string): Promise<T> {
    return Promise.race([
      promise,
      new Promise<T>((_, reject) =>
        setTimeout(() => reject(new Error(`${name} timed out`)), timeoutMs),
      ),
    ]);
  }

  const result: any = { errors };
  result.page = await read();

  if (options.headersUrl) {
    try {
      const response = await withTimeout(fetch(options.headersUrl), 'fetch headers');
      result.headers = await response.json();
    } catch (error) {
      errors.push(`headers: ${String((error as Error)?.message ?? error)}`);
    }
  }

  if (options.iframeUrl) {
    try {
      const frame = scope.document.createElement('iframe');
      const loaded = new Promise(resolve =>
        frame.addEventListener('load', resolve, { once: true }),
      );
      frame.src = options.iframeUrl;
      scope.document.body.appendChild(frame);
      await withTimeout(loaded, 'iframe load');
      result.iframe = await withTimeout(
        frame.contentWindow.eval(`(${options.readSurfaceSource})()`),
        'iframe read',
      );
    } catch (error) {
      errors.push(`iframe: ${String((error as Error)?.message ?? error)}`);
    }
  }

  if (options.workerUrl || options.workerSource) {
    try {
      const workerUrl =
        options.workerUrl ??
        URL.createObjectURL(new Blob([options.workerSource!], { type: 'text/javascript' }));
      const worker = new scope.Worker(workerUrl);
      result.worker = await withTimeout(
        new Promise((resolve, reject) => {
          worker.onmessage = (message: MessageEvent) => resolve(message.data);
          worker.onerror = (event: ErrorEvent) =>
            reject(new Error(event.message || 'worker error'));
        }),
        'worker read',
      );
      worker.terminate();
    } catch (error) {
      errors.push(`worker: ${String((error as Error)?.message ?? error)}`);
    }
  }
  return result;
}

/**
 * The script a worker runs: read the worker, fetch headersUrl from inside the worker, post both.
 */
export function workerScript(headersUrl?: string): string {
  return `(async () => {
  const reading = await (${readSurface.toString()})();
  ${
    headersUrl
      ? `try {
    reading.headers = await (await fetch(${JSON.stringify(headersUrl)})).json();
  } catch (error) {
    reading.errors.push('headers: ' + String(error && error.message || error));
  }`
      : ''
  }
  postMessage(reading);
})();`;
}

/**
 * Every client hint a site can ask for with Accept-CH. A server sends this list so that Chrome adds the
 * hints to later requests.
 */
export const allClientHints = [
  'Sec-CH-UA',
  'Sec-CH-UA-Arch',
  'Sec-CH-UA-Bitness',
  'Sec-CH-UA-Form-Factors',
  'Sec-CH-UA-Full-Version',
  'Sec-CH-UA-Full-Version-List',
  'Sec-CH-UA-Mobile',
  'Sec-CH-UA-Model',
  'Sec-CH-UA-Platform',
  'Sec-CH-UA-Platform-Version',
  'Sec-CH-UA-WoW64',
  'Sec-CH-Device-Memory',
  'Sec-CH-DPR',
  'Sec-CH-Viewport-Width',
  'Sec-CH-Viewport-Height',
  'Device-Memory',
  'DPR',
  'Viewport-Width',
];

// ---------------------------------------------------------------------------------------------------------
// Node side: a server for the collector, and the comparison of JavaScript values with request headers.
// ---------------------------------------------------------------------------------------------------------

export interface ICollectorRequests {
  // request headers by "<id>:<what>", in the order the server received them
  [idAndKind: string]: IHeaderPairs;
}

/**
 * A request handler for an HTTPS server (the coherence test uses Helpers.runHttpsServer). Every url takes
 * ?id= so the requests of one session can be told apart:
 * - /coherence/page: the page. Its response asks for every client hint (Accept-CH).
 * - /coherence/frame: the iframe.
 * - /coherence/worker.js: the worker. It reads itself and fetches /coherence/headers?from=worker.
 * - /coherence/headers: answers with the request headers it received, as [name, value] pairs.
 */
export function createCollectorRequestHandler(
  requests: ICollectorRequests,
): (req: import('http').IncomingMessage, res: import('http').ServerResponse) => void {
  return (req, res) => {
    const url = new URL(req.url ?? '/', 'https://localhost');
    const id = url.searchParams.get('id') ?? '';
    const pairs: IHeaderPairs = [];
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      pairs.push([req.rawHeaders[i], req.rawHeaders[i + 1]]);
    }
    const kind = url.pathname.replace('/coherence/', '');
    const from = url.searchParams.get('from');
    requests[`${id}:${from ? `${kind}-${from}` : kind}`] = pairs;

    if (kind === 'headers') {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(pairs));
    } else if (kind === 'worker.js') {
      res.setHeader('content-type', 'text/javascript');
      res.end(workerScript(`/coherence/headers?id=${id}&from=worker`));
    } else if (kind === 'page' || kind === 'frame') {
      res.setHeader('content-type', 'text/html');
      if (kind === 'page') res.setHeader('Accept-CH', allClientHints.join(', '));
      res.end(
        `<!DOCTYPE html><html><head><title>${kind}</title></head><body>${kind}</body></html>`,
      );
    } else {
      res.statusCode = 404;
      res.end();
    }
  };
}

/**
 * The script to evaluate in a page loaded from createCollectorRequestHandler's /coherence/page?id=<id>.
 */
export function collectorPageScript(id: string | number): string {
  const options = {
    readSurfaceSource: readSurface.toString(),
    iframeUrl: `/coherence/frame?id=${id}`,
    workerUrl: `/coherence/worker.js?id=${id}`,
    headersUrl: `/coherence/headers?id=${id}&from=page`,
  };
  return collectSurfacesScript(options);
}

/**
 * The expression that runs collectSurfaces in a page with these options.
 */
export function collectSurfacesScript(
  options: Omit<Parameters<typeof collectSurfaces>[0], 'read'>,
): string {
  return `(${collectSurfaces.toString()})(Object.assign(${JSON.stringify(options)}, { read: ${readSurface.toString()} }))`;
}

export function getHeader(headers: IHeaderPairs | undefined, name: string): string | undefined {
  const lower = name.toLowerCase();
  return headers?.find(([key]) => key.toLowerCase() === lower)?.[1];
}

/**
 * What each request header must hold for a browser whose JavaScript reports `reading`, written the way
 * Chrome writes it (structured header strings, "?0" booleans).
 */
export function expectedHeaders(reading: ISurfaceReading): Record<string, string> {
  const quote = (value: string): string => `"${value}"`;
  const brandList = (brands: { brand: string; version: string }[]): string =>
    brands?.map(x => `${quote(x.brand)};v=${quote(x.version)}`).join(', ');
  const ua = reading.userAgentData;
  const high = ua?.highEntropy ?? {};
  const expected: Record<string, string> = {
    'user-agent': reading.userAgent,
  };
  if (ua) {
    Object.assign(expected, {
      'sec-ch-ua': brandList(ua.brands),
      'sec-ch-ua-mobile': ua.mobile ? '?1' : '?0',
      'sec-ch-ua-platform': quote(ua.platform),
      'sec-ch-ua-arch': high.architecture === undefined ? undefined : quote(high.architecture),
      'sec-ch-ua-bitness': high.bitness === undefined ? undefined : quote(high.bitness),
      'sec-ch-ua-form-factors': high.formFactors?.map(quote).join(', '),
      'sec-ch-ua-full-version':
        high.uaFullVersion === undefined ? undefined : quote(high.uaFullVersion),
      'sec-ch-ua-full-version-list': brandList(high.fullVersionList),
      'sec-ch-ua-model': high.model === undefined ? undefined : quote(high.model),
      'sec-ch-ua-platform-version':
        high.platformVersion === undefined ? undefined : quote(high.platformVersion),
      'sec-ch-ua-wow64': high.wow64 === undefined ? undefined : high.wow64 ? '?1' : '?0',
    });
  }
  const memory = reading.hardware?.deviceMemory;
  if (memory !== undefined) {
    expected['device-memory'] = String(memory);
    expected['sec-ch-device-memory'] = String(memory);
  }
  if (reading.screen) {
    expected.dpr = String(reading.screen.devicePixelRatio);
    expected['sec-ch-dpr'] = String(reading.screen.devicePixelRatio);
    expected['viewport-width'] = String(reading.screen.innerWidth);
    expected['sec-ch-viewport-width'] = String(reading.screen.innerWidth);
    expected['sec-ch-viewport-height'] = String(reading.screen.innerHeight);
  }
  return expected;
}

/**
 * The request header sets a collection produced, by where the request came from.
 */
export function collectedHeaderSets(
  collected: ICollectedSurfaces,
  requests?: ICollectorRequests,
  id?: string | number,
): Record<string, IHeaderPairs> {
  const sets: Record<string, IHeaderPairs> = {};
  if (requests) {
    for (const [key, name] of [
      ['page', 'page document'],
      ['frame', 'iframe document'],
      ['worker.js', 'worker script'],
    ]) {
      const headers = requests[`${id}:${key}`];
      if (headers) sets[name] = headers;
    }
  }
  if (collected.headers) sets['page fetch'] = collected.headers;
  if (collected.worker?.headers) sets['worker fetch'] = collected.worker.headers;
  return sets;
}

/**
 * Flattens a reading to "path: value" rows, leaving out long lists (extensions, parameters) unless asked.
 */
export function flattenReading(reading: any, includeAll = false): Record<string, string> {
  const rows: Record<string, string> = {};
  const skip = new Set(['surface', 'errors', 'headers']);
  const longKeys = new Set([
    'parameters',
    'extensions',
    'shaderPrecision',
    'contextAttributes',
    'features',
  ]);
  function visit(value: any, path: string, key: string): void {
    if (!includeAll && longKeys.has(key)) {
      if (key === 'extensions' && Array.isArray(value))
        rows[`${path}.length`] = String(value.length);
      if (key === 'parameters' && value)
        rows[`${path}.MAX_TEXTURE_SIZE`] = JSON.stringify(value.MAX_TEXTURE_SIZE);
      return;
    }
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      for (const [childKey, child] of Object.entries(value)) {
        if (!path && skip.has(childKey)) continue;
        visit(child, path ? `${path}.${childKey}` : childKey, childKey);
      }
      return;
    }
    rows[path] = typeof value === 'string' ? value : JSON.stringify(value);
  }
  visit(reading, '', '');
  return rows;
}

/**
 * A plain-text table: one row per value, one column per surface, then one column per set of request
 * headers that carries the matching header.
 */
export function formatIdentityTable(
  collected: ICollectedSurfaces,
  headerSets: Record<string, IHeaderPairs> = {},
  includeAll = false,
): string {
  const surfaces = (['page', 'iframe', 'worker'] as const).filter(x => collected[x]);
  const flat = Object.fromEntries(surfaces.map(x => [x, flattenReading(collected[x], includeAll)]));
  const headerNames = Object.keys(headerSets);
  const rows: string[][] = [['value', ...surfaces, ...headerNames]];

  // which header carries which JavaScript value
  const headerForPath: Record<string, string> = {
    userAgent: 'user-agent',
    language: 'accept-language',
    'userAgentData.brands': 'sec-ch-ua',
    'userAgentData.mobile': 'sec-ch-ua-mobile',
    'userAgentData.platform': 'sec-ch-ua-platform',
    'userAgentData.highEntropy.architecture': 'sec-ch-ua-arch',
    'userAgentData.highEntropy.bitness': 'sec-ch-ua-bitness',
    'userAgentData.highEntropy.formFactors': 'sec-ch-ua-form-factors',
    'userAgentData.highEntropy.fullVersionList': 'sec-ch-ua-full-version-list',
    'userAgentData.highEntropy.model': 'sec-ch-ua-model',
    'userAgentData.highEntropy.platformVersion': 'sec-ch-ua-platform-version',
    'userAgentData.highEntropy.uaFullVersion': 'sec-ch-ua-full-version',
    'userAgentData.highEntropy.wow64': 'sec-ch-ua-wow64',
    'hardware.deviceMemory': 'device-memory',
    'screen.devicePixelRatio': 'sec-ch-dpr',
    'screen.innerWidth': 'sec-ch-viewport-width',
    'screen.innerHeight': 'sec-ch-viewport-height',
  };
  const paths = new Set<string>();
  for (const surface of surfaces) for (const path of Object.keys(flat[surface])) paths.add(path);
  for (const path of paths) {
    const row = [path, ...surfaces.map(x => flat[x][path] ?? '-')];
    for (const name of headerNames) {
      const header = headerForPath[path];
      row.push(header ? (getHeader(headerSets[name], header) ?? '-') : '');
    }
    rows.push(row);
  }
  // headers that no JavaScript value maps to, but that a detector reads
  for (const header of ['sec-ch-device-memory', 'dpr', 'viewport-width']) {
    rows.push([
      `(header) ${header}`,
      ...surfaces.map(() => ''),
      ...headerNames.map(x => getHeader(headerSets[x], header) ?? '-'),
    ]);
  }
  const errors = [
    ...(collected.errors ?? []),
    ...surfaces.flatMap(x => (collected[x]!.errors ?? []).map(e => `${x}: ${e}`)),
  ];

  const maxWidth = 40;
  const cell = (value: string): string =>
    value.length > maxWidth ? `${value.slice(0, maxWidth - 1)}…` : value;
  const widths = rows[0].map((_, i) => Math.max(...rows.map(row => cell(row[i] ?? '').length)));
  const lines = rows.map(row =>
    row.map((value, i) => cell(value ?? '').padEnd(widths[i])).join(' | '),
  );
  lines.splice(1, 0, widths.map(x => '-'.repeat(x)).join('-|-'));
  if (errors.length) lines.push('', 'Errors:', ...errors);
  return lines.join('\n');
}
