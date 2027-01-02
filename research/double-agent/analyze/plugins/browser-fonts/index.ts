import { DiffGradient } from '@double-agent/analyze/lib/scorers';
import { PositiveMatcher } from '@double-agent/analyze/lib/matchers';
import Plugin from '@double-agent/analyze/lib/Plugin';
import BaseCheck from '@double-agent/analyze/lib/checks/BaseCheck';
import BooleanCheck from '@double-agent/analyze/lib/checks/BooleanCheck';
import IFontProfile from '@double-agent/collect-browser-fonts/interfaces/IProfile';

/**
 * The fonts a page finds by measuring text must be the claimed operating system's: a font the reference doesn't
 * have (eg a Linux font under a macOS user agent) or one it has that's missing are both flagged.
 */
export default class BrowserFonts extends Plugin {
  initialize(profiles: IFontProfile[]) {
    const checks: any[] = [];
    for (const [profileIndex, profile] of profiles.entries()) {
      checks.push(...this.fromProfile(profileIndex, createChecks(profile)));
    }

    this.initializeProbes({
      layerKey: 'FNT',
      layerName: 'Fonts',
      checks,
      profiles,
      matcher: PositiveMatcher,
      scorer: DiffGradient,
    });
  }

  override runIndividual(profile: IFontProfile) {
    return this.runProbes('FNT', profile.userAgentId, createChecks(profile), undefined, {
      extraCheckKey: check => check.meta.path,
    });
  }
}

export function createChecks(profile: IFontProfile): BaseCheck[] {
  const { userAgentId } = profile;
  return [...new Set(profile.data?.fonts ?? [])].map(
    font => new BooleanCheck({ userAgentId }, { path: `font:${font}` }, true),
  );
}
