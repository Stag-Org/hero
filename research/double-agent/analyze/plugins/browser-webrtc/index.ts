import { DiffGradient } from '@double-agent/analyze/lib/scorers';
import { PositiveMatcher } from '@double-agent/analyze/lib/matchers';
import Plugin from '@double-agent/analyze/lib/Plugin';
import BaseCheck from '@double-agent/analyze/lib/checks/BaseCheck';
import StringCheck from '@double-agent/analyze/lib/checks/StringCheck';
import ExpectedValuesCheck from '@double-agent/analyze/lib/checks/ExpectedValuesCheck';
import IWebRtcProfile from '@double-agent/collect-browser-webrtc/interfaces/IProfile';

/**
 * A browser's WebRTC traffic leaves from its own host even when its requests go through a proxy. The public address
 * STUN reports must be the connection's, and the address DoubleAgent's STUN server saw must be the one the page read
 * (a page script can rewrite the candidates, not the packets). Chrome shows local addresses only as .local names.
 */
export default class BrowserWebRtc extends Plugin {
  initialize(profiles: IWebRtcProfile[]) {
    const checks: any[] = [];
    for (const [profileIndex, profile] of profiles.entries()) {
      checks.push(...this.fromProfile(profileIndex, createChecks(profile)));
    }

    this.initializeProbes({
      layerKey: 'RTC',
      layerName: 'WebRTC Addresses',
      checks,
      profiles,
      matcher: PositiveMatcher,
      scorer: DiffGradient,
    });
  }

  override runIndividual(profile: IWebRtcProfile) {
    return this.runProbes('RTC', profile.userAgentId, createChecks(profile));
  }
}

export function createChecks(profile: IWebRtcProfile): BaseCheck[] {
  const { userAgentId } = profile;
  const data = profile.data?.https;
  if (!data) return [];
  return [
    new StringCheck(
      { userAgentId },
      { path: 'webrtc.hostCandidates' },
      data.hostCandidates.join(',') || 'none',
    ),
    // no public address at all (UDP blocked) proves nothing either way
    new ExpectedValuesCheck(
      { userAgentId },
      { path: 'webrtc.publicAddress' },
      ['matches-connection', 'none'],
      data.publicAddress,
    ),
    new ExpectedValuesCheck(
      { userAgentId },
      { path: 'webrtc.stunServerAddress' },
      ['matches-candidate', 'not-seen'],
      data.stunServerAddress,
    ),
  ];
}
