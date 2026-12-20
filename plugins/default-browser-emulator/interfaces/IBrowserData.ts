import IBrowserEngineOption from '@stag-org/unblocked-specification/agent/browser/IBrowserEngineOption';

export default interface IBrowserData
  extends Omit<IDataCore, 'browserEngineOptions' | 'userAgentOptions'> {
  browserConfig: IDataBrowserConfig;
  clienthello: IDataClienthello;
  codecs: IDataCodecs;
  // undefined when the data has none
  windowChrome: IDataWindowChrome | undefined;
  windowFraming: IDataWindowFraming;
  windowNavigator: IDataWindowNavigator;
  http2Settings: IDataHttp2Settings;
  domPolyfill: IDataDomPolyfill | undefined;
  // one polyfill per kind of worker; undefined when the data has none for this host (#271)
  workerDomPolyfill: IDataWorkerDomPolyfill | undefined;
  windowBaseFraming: IDataWindowFraming;
  headers: IDataHeaders;
  speech: IDataSpeechVoices;
  // the fonts a page finds by measuring text on this system (browser-fonts.json)
  fonts: IDataFonts;
  // undefined for an operating system folder without user-agent-hints.json
  userAgentHints: IDataUserAgentHints | undefined;
}

/**
 * What real Chrome reported on one operating system (user-agent-hints.json, collected by DoubleAgent's
 * http-ua-hints plugin): the result of navigator.userAgentData.getHighEntropyValues, and the Sec-CH-UA-*
 * headers of a document request.
 */
export interface IDataUserAgentHints {
  jsHighEntropyHints: {
    architecture?: string;
    bitness?: string;
    brands?: { brand: string; version: string }[];
    formFactors?: string[];
    fullVersionList?: { brand: string; version: string }[];
    mobile?: boolean;
    model?: string;
    platform?: string;
    platformVersion?: string;
    uaFullVersion?: string;
    wow64?: boolean;
  };
  documentHeaders?: Record<string, string>;
}

export interface IDataBrowserConfig {
  defaultLocale: string;
  features: string[];
}

export interface IDataWindowNavigator {
  navigator: any;
}

export interface IDataDomPolyfill {
  add?: any[];
  remove?: any[];
  modify?: any[];
  reorder?: any[];
}

export interface IDataWorkerDomPolyfill {
  'dedicated-worker'?: IDataDomPolyfill;
  'shared-worker'?: IDataDomPolyfill;
  'service-worker'?: IDataDomPolyfill;
}

export interface IDataWindowChrome {
  chrome: any;
  prevProperty: string;
}

export interface IDataClienthello {
  version: string;
  ciphers: any[];
  compressionMethods: any[];
  extensions: any[];
}

export interface IDataCodecs {
  audioSupport: any;
  videoSupport: any;
  webRtcAudioCodecs: any;
  webRtcVideoCodecs: any;
  // recorded since #147 step 4: answers by test name, see lib/helpers/mediaAnswers
  mediaCapabilities?:
    | { decoding?: Record<string, string>; encoding?: Record<string, string> }
    | string;
  webCodecs?: Record<string, Record<string, string>>;
  keySystems?: Record<string, string>;
}

export interface IDataFonts {
  fonts: string[];
}

export interface IDataSpeechVoices {
  voices: {
    default: boolean;
    lang: string;
    localService: boolean;
    name: string;
    voiceURI: string;
  }[];
}

export interface IDataHttp2Settings {
  settings: any;
  ping: string;
  initialWindowSize: number;
  firstFrameWindowSize: number;
}

export interface IDataCore {
  pkg: any;
  browserEngineOptions: IDataBrowserEngineOptions;
}

export type IDataBrowserEngineOptions = IBrowserEngineOption[];

export interface IDataHeaders {
  [protocol: string]: {
    [resourceType: string]: IDataHeaderOrder[];
  };
}

export interface IDataHeaderOrder {
  originTypes: string[];
  method: string;
  order: string[];
  isRedirect: boolean;
  defaults: { [header: string]: string[] };
  orderKeys?: Set<string>; // constructed as accessed
}

export interface IDataWindowFraming {
  screenGapLeft: number;
  screenGapTop: number;
  screenGapRight: number;
  screenGapBottom: number;
  frameBorderWidth: number;
  frameBorderHeight: number;
  colorDepth?: number;
  devicePixelRatio?: number;
}
