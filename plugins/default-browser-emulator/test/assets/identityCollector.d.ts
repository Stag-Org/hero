/**
 * Reads what a website can learn about the device from one JavaScript "surface": a page, an iframe or a
 * worker. The coherence test (../coherence.test.ts) and the manual script (v26/coherence.cjs) inject these
 * functions into a browser with Function.prototype.toString, so each must be self-contained: no imports,
 * no references to anything outside its own body.
 */
export type ISurfaceName = 'page' | 'iframe' | 'worker';
export interface IWebGlReading {
    unmaskedBeforeExtension: {
        vendor: string;
        renderer: string;
    };
    unmaskedInOtherContext: {
        vendor: string;
        renderer: string;
    } | null;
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
    userAgentData: {
        brands: {
            brand: string;
            version: string;
        }[];
        mobile: boolean;
        platform: string;
        highEntropy: Record<string, any>;
        highEntropyKeys?: string[];
        highEntropyWithNoHintsKeys?: string[];
    } | undefined;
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
        offsetOfTimeZone: number | undefined;
        dateString: string;
    };
    webgl: IWebGlReading | {
        error: string;
    };
    webgl2: IWebGlReading | {
        error: string;
    };
    webgpu: {
        hasGpu: boolean;
        adapter: null | Record<string, any>;
        error?: string;
    };
    errors: string[];
}
export type IHeaderPairs = [name: string, value: string][];
export interface ICollectedSurfaces {
    page: ISurfaceReading;
    iframe?: ISurfaceReading;
    worker?: ISurfaceReading & {
        headers?: IHeaderPairs;
    };
    headers?: IHeaderPairs;
    errors: string[];
}
/**
 * Runs in a window or a worker. Returns everything in ISurfaceReading.
 */
export declare function readSurface(): Promise<ISurfaceReading>;
/**
 * Runs in a page. Reads the page, then a same-origin iframe loaded from iframeUrl, then a dedicated worker
 * started from workerUrl (which must call readSurface and post the result), and fetches headersUrl from the
 * page so the request headers a server receives come back too. Any of the urls may be left out.
 */
export declare function collectSurfaces(options: {
    readSurfaceSource: string;
    read?: () => Promise<ISurfaceReading>;
    iframeUrl?: string;
    workerUrl?: string;
    workerSource?: string;
    headersUrl?: string;
    timeoutMs?: number;
}): Promise<ICollectedSurfaces>;
/**
 * The script a worker runs: read the worker, fetch headersUrl from inside the worker, post both.
 */
export declare function workerScript(headersUrl?: string): string;
/**
 * Every client hint a site can ask for with Accept-CH. A server sends this list so that Chrome adds the
 * hints to later requests.
 */
export declare const allClientHints: string[];
export interface ICollectorRequests {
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
export declare function createCollectorRequestHandler(requests: ICollectorRequests): (req: import('http').IncomingMessage, res: import('http').ServerResponse) => void;
/**
 * The script to evaluate in a page loaded from createCollectorRequestHandler's /coherence/page?id=<id>.
 */
export declare function collectorPageScript(id: string | number): string;
/**
 * The expression that runs collectSurfaces in a page with these options.
 */
export declare function collectSurfacesScript(options: Omit<Parameters<typeof collectSurfaces>[0], 'read'>): string;
export declare function getHeader(headers: IHeaderPairs | undefined, name: string): string | undefined;
/**
 * What each request header must hold for a browser whose JavaScript reports `reading`, written the way
 * Chrome writes it (structured header strings, "?0" booleans).
 */
export declare function expectedHeaders(reading: ISurfaceReading): Record<string, string>;
/**
 * The request header sets a collection produced, by where the request came from.
 */
export declare function collectedHeaderSets(collected: ICollectedSurfaces, requests?: ICollectorRequests, id?: string | number): Record<string, IHeaderPairs>;
/**
 * Flattens a reading to "path: value" rows, leaving out long lists (extensions, parameters) unless asked.
 */
export declare function flattenReading(reading: any, includeAll?: boolean): Record<string, string>;
/**
 * A plain-text table: one row per value, one column per surface, then one column per set of request
 * headers that carries the matching header.
 */
export declare function formatIdentityTable(collected: ICollectedSurfaces, headerSets?: Record<string, IHeaderPairs>, includeAll?: boolean): string;
