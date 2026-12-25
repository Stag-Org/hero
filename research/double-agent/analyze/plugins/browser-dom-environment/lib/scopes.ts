import BaseCheck from '@double-agent/analyze/lib/checks/BaseCheck';
import BooleanCheck from '@double-agent/analyze/lib/checks/BooleanCheck';
import IBaseProfile from '@double-agent/collect/interfaces/IBaseProfile';
import CheckGenerator from './CheckGenerator';

/**
 * The workers and iframes DoubleAgent dumps besides the main window (collect plugin browser-dom-environment), by the
 * profile file suffix they are saved under. Their checks are named `<scope>:<path>`.
 */
export const scopesBySuffix = {
  'https-dedicated-worker': 'dedicatedWorker',
  'https-shared-worker': 'sharedWorker',
  'https-service-worker': 'serviceWorker',
  'https-iframe': 'iframe',
  'https-iframe-sandbox': 'iframeSandbox',
  'https-iframe-cross-domain': 'iframeCrossDomain',
} as const;

// navigator values a page can read in the main window and in each scope: real Chrome reports the same in all of them
const sharedNavigatorProps = [
  'userAgent',
  'appVersion',
  'platform',
  'hardwareConcurrency',
  'deviceMemory',
  'language',
  'languages',
];

export function scopeOfPath(path: string): string | undefined {
  const scope = path.split(':')[0];
  return Object.values(scopesBySuffix).includes(scope as any) ? scope : undefined;
}

/**
 * Checks for every scope the profile has: the scope's own objects (compared with the reference's same scope), and
 * whether its navigator values agree with the main window's.
 */
export function createScopeChecks(profile: IBaseProfile<any>): BaseCheck[] {
  const checks: BaseCheck[] = [];
  const mainWindow = profile.data.https?.window;
  for (const [suffix, scope] of Object.entries(scopesBySuffix)) {
    const dump = profile.data[suffix];
    if (!dump) continue;
    // a worker or frame dump is rooted at `self`; name it `window` so the path patterns in config apply to it too
    const asWindow = JSON.parse(
      JSON.stringify({ window: dump.self ?? dump.window, detached: dump.detached }).replace(
        /"self\./g,
        '"window.',
      ),
    );
    for (const check of new CheckGenerator(profile, asWindow).checks) {
      check.meta = { ...check.meta, path: `${scope}:${check.meta.path}` };
      checks.push(check);
    }
    if (mainWindow)
      checks.push(...createAgreementChecks(profile, scope, mainWindow, asWindow.window));
  }
  return checks;
}

function createAgreementChecks(
  profile: IBaseProfile<any>,
  scope: string,
  mainWindow: any,
  scopeWindow: any,
): BaseCheck[] {
  const { userAgentId } = profile;
  const checks: BaseCheck[] = [];
  for (const prop of sharedNavigatorProps) {
    const mainValue = readValue(mainWindow.navigator?.[prop]);
    const scopeValue = readValue(scopeWindow?.navigator?.[prop]);
    if (mainValue === undefined || scopeValue === undefined) continue;
    checks.push(
      new BooleanCheck(
        { userAgentId },
        { path: `${scope}:matchesWindow:navigator.${prop}` },
        mainValue === scopeValue,
      ),
    );
  }
  return checks;
}

// a dumped value (`{ _$type, _$value }`), or an array of them, as a comparable string
export function readValue(descriptor: any): string | undefined {
  if (!descriptor || typeof descriptor !== 'object') return undefined;
  if ('_$value' in descriptor) return JSON.stringify(descriptor._$value);
  const items = Object.keys(descriptor)
    .filter(key => /^\d+$/.test(key))
    .sort((a, b) => Number(a) - Number(b))
    .map(key => descriptor[key]?._$value);
  if (!items.length) return undefined;
  return JSON.stringify(items);
}
