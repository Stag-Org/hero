import type { ScriptInput } from './_utils';

export type Args = {
  userAgentString: string;
  platform: string;
  headless: boolean;
  pdfViewerEnabled: boolean;
  userAgentData: IUserAgentData;
  replaceUserAgentData: boolean;
  rtt: number;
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
  if (args.userAgentString) {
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

  if ('NetworkInformation' in self) {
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

  if (args.pdfViewerEnabled && 'pdfViewerEnabled' in self.navigator) {
    replaceGetter(self.navigator, 'pdfViewerEnabled', () => args.pdfViewerEnabled, {
      onlyForInstance: true,
    });
  }

  // always override
  replaceGetter(self.navigator, 'platform', () => args.platform, {
    onlyForInstance: true,
  });
}
