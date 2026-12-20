import IFingerprintProfile, {
  IProfileDataFingerprint,
} from '@double-agent/collect-browser-fingerprints/interfaces/IProfile';
import BaseCheck from '@double-agent/analyze/lib/checks/BaseCheck';
import BooleanCheck from '@double-agent/analyze/lib/checks/BooleanCheck';
import StringCheck from '@double-agent/analyze/lib/checks/StringCheck';

/**
 * Values that must agree with each other, as detectors check them (CreepJS, BotD): screen against window, memory
 * against the JavaScript heap limit, the GPU against the operating system, Intl against the time zone and
 * language. Each check is true on a real browser, so a reference profile turns it into a probe that expects true.
 * A check is made only when the profile has the values it needs (references collected before a value was read
 * don't have it), so the analyzer can't flag a check the references can't make.
 */
export default function createCoherenceChecks(profile: IFingerprintProfile): BaseCheck[] {
  const fingerprint = profile.data?.[0];
  if (!fingerprint) return [];
  const read = componentReader(fingerprint);
  const { userAgentId } = profile;
  const checks: BaseCheck[] = [];
  const add = (path: string, value: boolean | undefined): void => {
    if (value === undefined) return;
    checks.push(new BooleanCheck({ userAgentId }, { path: `coherence:${path}` }, value));
  };

  const [width, height] = read<number[]>('screenResolution') ?? [];
  const [availWidth, availHeight] = read<number[]>('availableScreenResolution') ?? [];
  if (width !== undefined && availWidth !== undefined) {
    add('screen.availWithinScreen', availWidth <= width && availHeight <= height);
  }

  const win = read<IWindowSize>('window');
  // Chrome reports an outer size of 0 for a window it doesn't show (BrowserStack's Windows machines do this), so
  // there's nothing to compare
  if (win?.outerWidth > 0 && win.outerHeight > 0 && availWidth !== undefined) {
    // a maximized window on Windows hangs 8 pixels past each edge of the available area
    const overhang = 16;
    add(
      'window.withinScreen',
      win.outerWidth <= availWidth + overhang && win.outerHeight <= availHeight + overhang,
    );
    add(
      'window.innerWithinOuter',
      win.innerWidth <= win.outerWidth && win.innerHeight <= win.outerHeight,
    );
    // headless Chrome has no toolbar, so its outer and inner heights are the same
    add('window.hasBrowserUi', win.outerHeight > win.innerHeight);
  }

  const deviceMemory = read<number | string>('deviceMemory');
  if (typeof deviceMemory === 'number') {
    // Chrome rounds to a power of two
    add('memory.deviceMemoryIsPowerOfTwo', Number.isInteger(Math.log2(deviceMemory)));
  }
  const cores = read<number | string>('hardwareConcurrency');
  if (typeof cores === 'number') {
    add('cores.isPositiveInteger', Number.isInteger(cores) && cores >= 1);
  }
  const heapLimit = read<number | string>('jsHeapSizeLimit');
  if (typeof heapLimit === 'number') {
    // Chrome sets the limit from the machine's memory; it must be one a real browser of this kind has
    checks.push(
      new StringCheck(
        { userAgentId },
        { path: 'coherence:memory.jsHeapSizeLimit' },
        String(heapLimit),
      ),
    );
  }

  const gpu = read<string>('webglVendorAndRenderer');
  const os = osOfUserAgentId(userAgentId);
  if (gpu && gpu !== 'not available' && !gpu.startsWith('error')) {
    const [vendor, renderer = ''] = gpu.split('~');
    add('gpu.matchesOs', rendererMatchesOs(renderer, os));
    add('gpu.vendorMatchesRenderer', vendorMatchesRenderer(vendor, renderer));
  }

  const languages = read<string[]>('languages');
  const language = read<string>('language');
  if (languages?.length && language) add('languages.firstIsLanguage', languages[0] === language);

  const intl = read<IIntl>('intl');
  const timezoneOffset = read<number>('timezoneOffset');
  const intlOffset =
    intl?.timeZone && intl.now ? offsetOfTimeZone(intl.timeZone, intl.now) : undefined;
  if (intlOffset !== undefined && typeof timezoneOffset === 'number') {
    add('intl.timeZoneMatchesOffset', intlOffset === timezoneOffset);
  }
  if (intl?.locale && language) {
    add('intl.localeMatchesLanguage', primaryLanguage(intl.locale) === primaryLanguage(language));
  }
  return checks;
}

interface IWindowSize {
  outerWidth: number;
  outerHeight: number;
  innerWidth: number;
  innerHeight: number;
}

interface IIntl {
  locale: string;
  timeZone: string;
  now: number;
}

function componentReader(fingerprint: IProfileDataFingerprint) {
  const byKey = new Map(fingerprint.components.map(x => [x.key, x.value as unknown]));
  return <T>(key: string): T | undefined => byKey.get(key) as T;
}

export function osOfUserAgentId(userAgentId: string): 'mac' | 'windows' | 'linux' | 'other' {
  if (userAgentId.startsWith('mac-os')) return 'mac';
  if (userAgentId.startsWith('windows')) return 'windows';
  if (userAgentId.startsWith('linux') || userAgentId.startsWith('ubuntu')) return 'linux';
  return 'other';
}

/**
 * Chrome draws WebGL with ANGLE, which uses Metal on macOS and Direct3D on Windows. SwiftShader (software) is
 * what Chrome uses with no GPU; Chrome has needed a flag for it since version 137, so no ordinary user has it.
 */
export function rendererMatchesOs(renderer: string, os: string): boolean {
  if (/SwiftShader/i.test(renderer)) return false;
  if (os === 'mac') return /Metal Renderer|OpenGL Engine/.test(renderer);
  if (os === 'windows') return /Direct3D|D3D(9|11)/.test(renderer);
  if (os === 'linux') return /OpenGL|Vulkan|Mesa/i.test(renderer);
  return true;
}

// "Google Inc. (Apple)" with "ANGLE (Apple, ANGLE Metal Renderer: Apple M4 Pro, ...)"
function vendorMatchesRenderer(vendor: string, renderer: string): boolean {
  const vendorName = vendor.match(/\(([^)]+)\)/)?.[1];
  const rendererVendor = renderer.match(/^ANGLE \(([^,]+),/)?.[1];
  if (!vendorName || !rendererVendor) return true;
  return vendorName === rendererVendor;
}

// minutes, the way Date.prototype.getTimezoneOffset counts them (west of UTC is positive)
export function offsetOfTimeZone(timeZone: string, at: number): number | undefined {
  try {
    const name = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' })
      .formatToParts(new Date(at))
      .find(x => x.type === 'timeZoneName')?.value;
    const match = name?.match(/GMT([+-])(\d{2}):(\d{2})/);
    if (!match) return name === 'GMT' ? 0 : undefined;
    const minutes = Number(match[2]) * 60 + Number(match[3]);
    return match[1] === '+' && minutes ? -minutes : minutes;
  } catch {
    return undefined;
  }
}

function primaryLanguage(locale: string): string {
  return locale.split('-')[0].toLowerCase();
}
