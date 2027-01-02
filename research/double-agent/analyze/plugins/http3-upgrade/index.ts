import { DiffGradient } from '@double-agent/analyze/lib/scorers';
import { PositiveMatcher } from '@double-agent/analyze/lib/matchers';
import Plugin from '@double-agent/analyze/lib/Plugin';
import BaseCheck from '@double-agent/analyze/lib/checks/BaseCheck';
import BooleanCheck from '@double-agent/analyze/lib/checks/BooleanCheck';
import StringCheck from '@double-agent/analyze/lib/checks/StringCheck';
import IHttp3Profile from '@double-agent/collect-http3-upgrade/interfaces/IProfile';

/**
 * Whether the browser tried HTTP/3 after the page advertised it, and with which QUIC version, compared with the
 * reference browser. Real Chrome tries on a direct connection; behind a proxy it never does (docs/decisions/http3.md),
 * so this flags a proxied browser too: read it as "this connection is not a direct one".
 */
export default class Http3Upgrade extends Plugin {
  initialize(profiles: IHttp3Profile[]) {
    const checks: any[] = [];
    for (const [profileIndex, profile] of profiles.entries()) {
      checks.push(...this.fromProfile(profileIndex, createChecks(profile)));
    }

    this.initializeProbes({
      layerKey: 'H3U',
      layerName: 'HTTP/3 Upgrade',
      checks,
      profiles,
      matcher: PositiveMatcher,
      scorer: DiffGradient,
    });
  }

  override runIndividual(profile: IHttp3Profile) {
    return this.runProbes('H3U', profile.userAgentId, createChecks(profile));
  }
}

export function createChecks(profile: IHttp3Profile): BaseCheck[] {
  const { userAgentId } = profile;
  const data = profile.data?.https;
  if (!data) return [];
  const checks: BaseCheck[] = [
    new BooleanCheck({ userAgentId }, { path: 'h3.attempted' }, data.attempted),
  ];
  if (data.attempted) {
    checks.push(new StringCheck({ userAgentId }, { path: 'h3.quicVersion' }, data.quicVersion));
  }
  return checks;
}
