/**
 * Enum for types of bots.
 * Specific types of bots come first, followed by automation technologies.
 */
export type BotKind = string;
export namespace BotKind {
    let Awesomium: string;
    let Cef: string;
    let CefSharp: string;
    let CoachJS: string;
    let Electron: string;
    let FMiner: string;
    let Geb: string;
    let NightmareJS: string;
    let Phantomas: string;
    let PhantomJS: string;
    let Rhino: string;
    let Selenium: string;
    let Sequentum: string;
    let SlimerJS: string;
    let WebDriverIO: string;
    let WebDriver: string;
    let HeadlessChrome: string;
    let Unknown: string;
}
/**
 * Bot detection error.
 */
export class BotdError extends Error {
    /**
     * Creates a new BotdError.
     *
     * @class
     */
    constructor(state: any, message: any);
    state: any;
}
export function collect(sources: any): Promise<{}>;
declare namespace index {
    export { load };
}
export function detect(components: any, detectors: any): {}[];
export namespace detectors {
    export { detectAppVersion };
    export { detectDocumentAttributes };
    export { detectErrorTrace };
    export { detectEvalLengthInconsistency };
    export { detectFunctionBind };
    export { detectLanguagesLengthInconsistency };
    export { detectNotificationPermissions };
    export { detectPluginsArray };
    export { detectPluginsLengthInconsistency };
    export { detectProcess };
    export { detectUserAgent };
    export { detectWebDriver };
    export { detectWebGL };
    export { detectWindowExternal };
    export { detectWindowSize };
    export { detectMimeTypesConsistent };
    export { detectProductSub };
    export { detectDistinctiveProperties };
}
export function load({ monitoring }?: {
    monitoring?: boolean;
}): Promise<BotDetector>;
export namespace sources {
    export { isAndroid as android };
    export { getBrowserKind as browserKind };
    export { getBrowserEngineKind as browserEngineKind };
    export { getDocumentFocus as documentFocus };
    export { getUserAgent as userAgent };
    export { getAppVersion as appVersion };
    export { getRTT as rtt };
    export { getWindowSize as windowSize };
    export { getPluginsLength as pluginsLength };
    export { getPluginsArray as pluginsArray };
    export { getErrorTrace as errorTrace };
    export { getProductSub as productSub };
    export { getWindowExternal as windowExternal };
    export { areMimeTypesConsistent as mimeTypesConsistent };
    export { getEvalLength as evalLength };
    export { getWebGL as webGL };
    export { getWebDriver as webDriver };
    export { getLanguages as languages };
    export { getNotificationPermissions as notificationPermissions };
    export { getDocumentElementKeys as documentElementKeys };
    export { getFunctionBind as functionBind };
    export { getProcess as process };
    export { checkDistinctiveProperties as distinctiveProps };
}
declare function detectAppVersion({ appVersion }: {
    appVersion: any;
}): string | false;
declare function detectDocumentAttributes({ documentElementKeys }: {
    documentElementKeys: any;
}): string | false;
declare function detectErrorTrace({ errorTrace }: {
    errorTrace: any;
}): string | false;
declare function detectEvalLengthInconsistency({ evalLength, browserKind, browserEngineKind, }: {
    evalLength: any;
    browserKind: any;
    browserEngineKind: any;
}): boolean;
declare function detectFunctionBind({ functionBind }: {
    functionBind: any;
}): string;
declare function detectLanguagesLengthInconsistency({ languages }: {
    languages: any;
}): string;
declare function detectNotificationPermissions({ notificationPermissions, browserKind, }: {
    notificationPermissions: any;
    browserKind: any;
}): string | false;
declare function detectPluginsArray({ pluginsArray }: {
    pluginsArray: any;
}): string;
declare function detectPluginsLengthInconsistency({ pluginsLength, android, browserKind, browserEngineKind, }: {
    pluginsLength: any;
    android: any;
    browserKind: any;
    browserEngineKind: any;
}): string;
declare function detectProcess({ process }: {
    process: any;
}): string | false;
declare function detectUserAgent({ userAgent }: {
    userAgent: any;
}): string | false;
declare function detectWebDriver({ webDriver }: {
    webDriver: any;
}): string;
declare function detectWebGL({ webGL }: {
    webGL: any;
}): string;
declare function detectWindowExternal({ windowExternal }: {
    windowExternal: any;
}): string | false;
declare function detectWindowSize({ windowSize, documentFocus }: {
    windowSize: any;
    documentFocus: any;
}): string | false;
declare function detectMimeTypesConsistent({ mimeTypesConsistent }: {
    mimeTypesConsistent: any;
}): string;
declare function detectProductSub({ productSub, browserKind }: {
    productSub: any;
    browserKind: any;
}): string | false;
declare function detectDistinctiveProperties({ distinctiveProps }: {
    distinctiveProps: any;
}): string | false;
/**
 * Class representing a bot detector.
 *
 * @class
 * @implements {BotDetectorInterface}
 */
declare class BotDetector implements BotDetectorInterface {
    components: {};
    detections: {};
    getComponents(): {};
    getDetections(): {};
    /**
     * @inheritdoc
     */
    detect(): {};
    /**
     * @inheritdoc
     */
    collect(): Promise<{}>;
}
declare function isAndroid(): boolean;
declare function getBrowserKind(): "chrome" | "unknown" | "edge" | "safari" | "firefox" | "opera" | "internet_explorer" | "wechat";
declare function getBrowserEngineKind(): "chromium" | "unknown" | "webkit" | "gecko";
declare function getDocumentFocus(): boolean;
declare function getUserAgent(): string;
declare function getAppVersion(): string;
declare function getRTT(): any;
declare function getWindowSize(): {
    outerWidth: number;
    outerHeight: number;
    innerWidth: number;
    innerHeight: number;
};
declare function getPluginsLength(): number;
declare function getPluginsArray(): boolean;
declare function getErrorTrace(): string;
declare function getProductSub(): string;
declare function getWindowExternal(): string;
declare function areMimeTypesConsistent(): boolean;
declare function getEvalLength(): number;
declare function getWebGL(): {
    vendor: any;
    renderer: any;
};
declare function getWebDriver(): boolean;
declare function getLanguages(): any[];
declare function getNotificationPermissions(): Promise<boolean>;
declare function getDocumentElementKeys(): string[];
declare function getFunctionBind(): string;
declare function getProcess(): NodeJS.Process;
declare function checkDistinctiveProperties(): {};
export { index as default };
