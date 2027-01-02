import IFingerprintProfile from '@double-agent/collect-browser-fingerprints/interfaces/IProfile';
import SessionFingerprintCheck from './checks/SessionFingerprintCheck';
import UniqueFingerprintCheck from './checks/UniqueFingerprintCheck';
import createCoherenceChecks from './coherence';

export default class CheckGenerator {
  public readonly checks = [];

  private readonly profile: IFingerprintProfile;

  // sessionProfiles: those of every session judged together, for an over-time run
  constructor(
    profile: IFingerprintProfile,
    private readonly sessionProfiles: IFingerprintProfile[] = [profile],
  ) {
    this.profile = profile;
    this.extractChecks();
  }

  private extractChecks() {
    const { userAgentId } = this.profile;

    const fingerprints = this.profile.data.map(x => x.browserHash);
    this.checks.push(
      new SessionFingerprintCheck({ userAgentId }, { path: 'fingerprint-js' }, fingerprints),
    );
    this.checks.push(
      new UniqueFingerprintCheck(
        { isUniversal: true },
        { path: 'fingerprint-js' },
        fingerprints[0],
        this.sessionProfiles.filter(x => x.data[0]?.browserHash === fingerprints[0]).length,
      ),
    );
    this.checks.push(...createCoherenceChecks(this.profile));
  }

  // The tested profile's answer to each probe a reference can make: one that asks for two samples, or for one
  public createSessionChecks(): SessionFingerprintCheck[] {
    const { userAgentId, data } = this.profile;
    const fingerprints = data.map(x => x.browserHash);
    return [1, 2].map(
      samplesNeeded =>
        new SessionFingerprintCheck(
          { userAgentId },
          { path: 'fingerprint-js' },
          fingerprints,
          samplesNeeded,
        ),
    );
  }
}
