import { DiffGradient } from '@double-agent/analyze/lib/scorers';
import { PositiveMatcher } from '@double-agent/analyze/lib/matchers';
import Plugin from '@double-agent/analyze/lib/Plugin';
import BaseCheck from '@double-agent/analyze/lib/checks/BaseCheck';
import ExpectedValuesCheck from '@double-agent/analyze/lib/checks/ExpectedValuesCheck';
import IIpLocationProfile from '@double-agent/collect-ip-location/interfaces/IProfile';

/**
 * The time zone must be the IP's (or share its UTC offset), and the first language one of the IP country's, or
 * English. The reference browsers' own results don't matter: the expected values are the same for every user agent.
 */
export default class IpLocation extends Plugin {
  initialize(profiles: IIpLocationProfile[]) {
    const checks: any[] = [];
    for (const [profileIndex, profile] of profiles.entries()) {
      checks.push(...this.fromProfile(profileIndex, createChecks(profile)));
    }

    this.initializeProbes({
      layerKey: 'IPL',
      layerName: 'IP Location',
      checks,
      profiles,
      matcher: PositiveMatcher,
      scorer: DiffGradient,
    });
  }

  override runIndividual(profile: IIpLocationProfile) {
    return this.runProbes('IPL', profile.userAgentId, createChecks(profile));
  }
}

export function createChecks(profile: IIpLocationProfile): BaseCheck[] {
  const { userAgentId } = profile;
  const data = profile.data?.https;
  if (!data) return [];
  return [
    new ExpectedValuesCheck(
      { userAgentId },
      { path: 'ip.timeZone' },
      ['matches-ip', 'unknown'],
      data.timeZone,
    ),
    new ExpectedValuesCheck(
      { userAgentId },
      { path: 'ip.language' },
      ['matches-ip-country', 'english', 'unknown'],
      data.language,
    ),
  ];
}
