import IProfile from '@double-agent/collect-http-ua-hints/interfaces/IProfile';
import IHeaderDataPage from '@double-agent/collect/interfaces/IHeaderDataPage';
import BooleanCheck from '@double-agent/analyze/lib/checks/BooleanCheck';
import StringCheck from '@double-agent/analyze/lib/checks/StringCheck';
import BaseCheck from '@double-agent/analyze/lib/checks/BaseCheck';

type IHighEntropyValues = {
  brands?: { brand: string; version: string }[];
  fullVersionList?: { brand: string; version: string }[];
  mobile?: boolean;
  platform?: string;
  platformVersion?: string;
  architecture?: string;
  bitness?: string;
  model?: string;
  wow64?: boolean;
  formFactors?: string[];
};

/**
 * Client hints (the sec-ch-* request headers), checked three ways:
 * - which hints each request sends, before and after the page asks for more with Accept-CH;
 * - that the hints agree with the User-Agent header;
 * - that they agree with what the page's script reads from navigator.userAgentData.getHighEntropyValues().
 * Values that differ between machines (viewport, dpr, memory) are compared only as present or not.
 */
export default class CheckGenerator {
  public readonly checks: BaseCheck[] = [];

  private readonly userAgentId: string;

  constructor(private readonly profile: IProfile) {
    this.userAgentId = profile.userAgentId;
    const { headers = [], jsHighEntropyHints } = profile.data;
    this.createHintSetChecks(headers);
    this.createUserAgentChecks(headers);
    if (jsHighEntropyHints) {
      this.createJsChecks(jsHighEntropyHints as IHighEntropyValues);
      this.createHeadersMatchJsChecks(headers, jsHighEntropyHints as IHighEntropyValues);
    }
  }

  // Each kind of request's hint names. A request can be made more than once (before and after Accept-CH), so the
  // value lists every distinct set it sent.
  private createHintSetChecks(headers: IHeaderDataPage[]): void {
    const setsByKey = new Map<string, Set<string>>();
    for (const page of headers) {
      const path = page.pathname.replace(/^\/[^/]+/, '');
      // the script's POST /save was recorded as a Document before it was a Fetch: the saved probes name it that
      const resourceType = page.method === 'POST' ? 'Document' : page.resourceType;
      const key = `${page.protocol}:${page.domainType}:${resourceType}:${path}`;
      const names = hintHeaders(page)
        .map(([name]) => name.toLowerCase())
        .sort()
        .join(',');
      if (!setsByKey.has(key)) setsByKey.set(key, new Set());
      setsByKey.get(key).add(names || 'none');
    }
    for (const [key, sets] of setsByKey) {
      const value = [...sets].sort().join(' | ');
      this.checks.push(
        new StringCheck({ userAgentId: this.userAgentId }, { path: `hints:${key}` }, value),
      );
    }
  }

  private createUserAgentChecks(headers: IHeaderDataPage[]): void {
    let brandsMatch: boolean;
    let platformMatches: boolean;
    let mobileMatches: boolean;
    for (const page of headers) {
      const userAgent = getHeader(page, 'user-agent');
      if (!userAgent) continue;

      const brands = getHeader(page, 'sec-ch-ua');
      if (brands !== undefined) {
        const major = userAgent.match(/Chrome\/(\d+)/)?.[1];
        const engineBrand = parseBrandList(brands).find(x =>
          ['Chromium', 'Google Chrome', 'Microsoft Edge'].includes(x.brand),
        );
        brandsMatch = (brandsMatch ?? true) && !!major && engineBrand?.version === major;
      }

      const platform = getHeader(page, 'sec-ch-ua-platform');
      if (platform !== undefined) {
        platformMatches =
          (platformMatches ?? true) && parseString(platform) === platformFromUserAgent(userAgent);
      }

      const mobile = getHeader(page, 'sec-ch-ua-mobile');
      if (mobile !== undefined) {
        mobileMatches =
          (mobileMatches ?? true) && parseBoolean(mobile) === / Mobile/.test(userAgent);
      }
    }

    const { userAgentId } = this;
    if (brandsMatch !== undefined) {
      this.checks.push(
        new BooleanCheck({ userAgentId }, { path: 'userAgent.brandVersion' }, brandsMatch),
      );
    }
    if (platformMatches !== undefined) {
      this.checks.push(
        new BooleanCheck({ userAgentId }, { path: 'userAgent.platform' }, platformMatches),
      );
    }
    if (mobileMatches !== undefined) {
      this.checks.push(
        new BooleanCheck({ userAgentId }, { path: 'userAgent.mobile' }, mobileMatches),
      );
    }
  }

  private createJsChecks(js: IHighEntropyValues): void {
    const { userAgentId } = this;
    this.checks.push(
      new StringCheck({ userAgentId }, { path: 'js.keys' }, Object.keys(js).sort().join(',')),
    );
    this.checks.push(
      new StringCheck(
        { userAgentId },
        { path: 'js.formFactors' },
        js.formFactors ? js.formFactors.join(',') : 'none',
      ),
    );
  }

  // Every request that sent a hint must agree with the script's value for it
  private createHeadersMatchJsChecks(headers: IHeaderDataPage[], js: IHighEntropyValues): void {
    const expected: [string, (value: string) => boolean][] = [];
    const add = (name: string, isMatch: (value: string) => boolean, jsValue: unknown): void => {
      if (jsValue !== undefined && jsValue !== null) expected.push([name, isMatch]);
    };
    add('sec-ch-ua', x => sameBrands(parseBrandList(x), js.brands), js.brands);
    add(
      'sec-ch-ua-full-version-list',
      x => sameBrands(parseBrandList(x), js.fullVersionList),
      js.fullVersionList,
    );
    add('sec-ch-ua-mobile', x => parseBoolean(x) === js.mobile, js.mobile);
    add('sec-ch-ua-platform', x => parseString(x) === js.platform, js.platform);
    add(
      'sec-ch-ua-platform-version',
      x => parseString(x) === js.platformVersion,
      js.platformVersion,
    );
    add('sec-ch-ua-arch', x => parseString(x) === js.architecture, js.architecture);
    add('sec-ch-ua-bitness', x => parseString(x) === js.bitness, js.bitness);
    add('sec-ch-ua-model', x => parseString(x) === js.model, js.model);
    add('sec-ch-ua-wow64', x => parseBoolean(x) === js.wow64, js.wow64);
    add(
      'sec-ch-ua-form-factors',
      x => parseStringList(x).join(',') === js.formFactors?.join(','),
      js.formFactors,
    );

    for (const [name, isMatch] of expected) {
      let matches: boolean;
      for (const page of headers) {
        const value = getHeader(page, name);
        if (value === undefined) continue;
        matches = (matches ?? true) && isMatch(value);
      }
      if (matches === undefined) continue;
      this.checks.push(
        new BooleanCheck({ userAgentId: this.userAgentId }, { path: `matchesJs:${name}` }, matches),
      );
    }
  }
}

function hintHeaders(page: IHeaderDataPage): string[][] {
  return page.rawHeaders.filter(([name]) => name.toLowerCase().startsWith('sec-ch-'));
}

function getHeader(page: IHeaderDataPage, name: string): string | undefined {
  return page.rawHeaders.find(([key]) => key.toLowerCase() === name)?.[1];
}

// a structured-field list of brands, eg "Chromium";v="158", "Not.A/Brand";v="24"
export function parseBrandList(value: string): { brand: string; version: string }[] {
  const brands: { brand: string; version: string }[] = [];
  for (const match of value.matchAll(/"((?:[^"\\]|\\.)*)"\s*;\s*v="((?:[^"\\]|\\.)*)"/g)) {
    brands.push({ brand: match[1].replace(/\\(.)/g, '$1'), version: match[2] });
  }
  return brands;
}

function parseString(value: string): string {
  return value
    .trim()
    .replace(/^"(.*)"$/, '$1')
    .replace(/\\(.)/g, '$1');
}

function parseStringList(value: string): string[] {
  return value
    .split(',')
    .map(x => parseString(x))
    .filter(Boolean);
}

function parseBoolean(value: string): boolean {
  return value.trim() === '?1';
}

function sameBrands(
  header: { brand: string; version: string }[],
  js: { brand: string; version: string }[] = [],
): boolean {
  return (
    JSON.stringify(header) === JSON.stringify(js.map(({ brand, version }) => ({ brand, version })))
  );
}

function platformFromUserAgent(userAgent: string): string {
  if (/Android/.test(userAgent)) return 'Android';
  if (/CrOS/.test(userAgent)) return 'Chrome OS';
  if (/Windows/.test(userAgent)) return 'Windows';
  if (/Macintosh|Mac OS X/.test(userAgent)) return 'macOS';
  if (/Linux/.test(userAgent)) return 'Linux';
  return 'Unknown';
}
