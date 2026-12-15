import type { ScriptInput } from './_utils';

export type Args = {
  userAgentString: string;
  platform: string;
  headless: boolean;
  pdfViewerEnabled: boolean;
  // null when the emulator data has no navigator.userAgentData
  userAgentData: IUserAgentData | null;
  replaceUserAgentData: boolean;
  // only before Chrome 142, which reports the RTT natively
  rtt?: number;
};

// keep in sync with interfaces/IUserAgentData (injected scripts can't import it)
type IUserAgentData = {
  brands: { brand: string; version: string }[];
  fullVersionList: { brand: string; version: string }[];
  platform: string;
  platformVersion: string;
  uaFullVersion: string;
  architecture: string;
  bitness: string;
  model: string;
  mobile: boolean;
  wow64: boolean;
  formFactors: string[];
};

export function main({
  args,
  utils: { replaceGetter, replaceFunction, ObjectCached, ReflectCached },
}: ScriptInput<Args>) {
  // Chrome reports the user agent and platform from Emulation.setUserAgentOverride in pages and frames, but not
  // in workers (shared and service workers keep the host's user agent, every worker keeps the host's platform).
  // So the user agent is replaced in workers only (#46). A frame removed from its page reports an empty user agent,
  // as in real Chrome, but the host's platform, so pages keep the platform getter.
  const isWorker = 'WorkerGlobalScope' in self;

  if (args.userAgentString && isWorker) {
    replaceGetter(self.navigator, 'userAgent', () => args.userAgentString, {
      onlyForInstance: true,
    });
    replaceGetter(
      self.navigator,
      'appVersion',
      () => args.userAgentString.replace('Mozilla/', ''),
      { onlyForInstance: true },
    );
  }

  if (args.rtt !== undefined && args.rtt !== null && 'NetworkInformation' in self) {
    // Chrome's getter runs first, so reading it from anything but a NetworkInformation throws as in Chrome
    replaceGetter((self.NetworkInformation as any).prototype as any, 'rtt', (target, thisArg) => {
      ReflectCached.apply(target, thisArg, []);
      return args.rtt;
    });
  }

  // Chrome reports the session's client hints itself, in JavaScript and in headers alike, from the
  // userAgentMetadata that setUserAgent passes over the DevTools protocol, so navigator.userAgentData
  // is normally left alone: a replaced function is one more thing a site can detect. It is replaced
  // only where Chrome can't report them: versions before 139 (no formFactors in the protocol), and
  // scopes that ignore the override (service workers of older Chrome still report the host platform).
  const navigatorUAData = (self.navigator as any).userAgentData;
  if (
    args.userAgentData &&
    navigatorUAData &&
    (args.replaceUserAgentData || navigatorUAData.platform !== args.userAgentData.platform)
  ) {
    const data = args.userAgentData;
    const copy = (value: any): any =>
      Array.isArray(value) ? value.map(x => (typeof x === 'object' ? { ...x } : x)) : value;

    // Each replacement calls Chrome's own function first, so a wrong `this` or a bad argument fails
    // with Chrome's own error.
    replaceGetter(navigatorUAData, 'brands', (target, thisArg) => {
      ReflectCached.apply(target, thisArg, []);
      return ObjectCached.freeze(copy(data.brands));
    });
    replaceGetter(navigatorUAData, 'mobile', (target, thisArg) => {
      ReflectCached.apply(target, thisArg, []);
      return data.mobile;
    });
    replaceGetter(navigatorUAData, 'platform', (target, thisArg) => {
      ReflectCached.apply(target, thisArg, []);
      return data.platform;
    });
    replaceFunction(navigatorUAData, 'toJSON', (target, thisArg, argArray) => {
      ReflectCached.apply(target, thisArg, argArray);
      return { brands: copy(data.brands), mobile: data.mobile, platform: data.platform };
    });
    // Chrome's answer decides which keys come back, and in which order (always brands, mobile and
    // platform, plus the known hints asked for, sorted by name). Only the values are replaced.
    replaceFunction(navigatorUAData, 'getHighEntropyValues', async (target, thisArg, argArray) => {
      const values: Record<string, unknown> = await ReflectCached.apply(target, thisArg, argArray);
      const result: Record<string, unknown> = {};
      for (const key of ObjectCached.keys(values)) {
        result[key] = key in data ? copy((data as any)[key]) : values[key];
      }
      return result;
    });
  }

  // only where Chrome reports something else: a replaced getter is visible to a page (#98)
  if (
    args.pdfViewerEnabled &&
    'pdfViewerEnabled' in self.navigator &&
    self.navigator.pdfViewerEnabled !== args.pdfViewerEnabled
  ) {
    replaceGetter(self.navigator, 'pdfViewerEnabled', (target, thisArg, argArray) => {
      ReflectCached.apply(target, thisArg, argArray);
      return args.pdfViewerEnabled;
    });
  }

  // any navigator of the session, also one from another frame (#98); Chrome's getter checks the receiver first
  replaceGetter(self.navigator, 'platform', (target, thisArg, argArray) => {
    ReflectCached.apply(target, thisArg, argArray);
    return args.platform;
  });
}
