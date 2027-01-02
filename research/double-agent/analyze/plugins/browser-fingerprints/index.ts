import { DiffGradient } from '@double-agent/analyze/lib/scorers';
import { PositiveMatcher } from '@double-agent/analyze/lib/matchers';
import Plugin from '@double-agent/analyze/lib/Plugin';
import IFingerprintProfile from '@double-agent/collect-browser-fingerprints/interfaces/IProfile';
import CheckGenerator from './lib/CheckGenerator';

export default class BrowserFingerprints extends Plugin {
  initialize(profiles: IFingerprintProfile[]) {
    const checks: any[] = [];
    for (const [profileIndex, profile] of profiles.entries()) {
      const checkGenerator = new CheckGenerator(profile);
      checks.push(...this.fromProfile(profileIndex, checkGenerator.checks));
    }

    this.initializeProbes({
      layerKey: 'FNG',
      layerName: 'Fingerprints',
      // description: 'Compares header order, capitalization and default values to normal (recorded) user agent values',
      checks,
      profiles,
      matcher: PositiveMatcher,
      scorer: DiffGradient,
    });
  }

  override runIndividual(profile: IFingerprintProfile) {
    const checkGenerator = new CheckGenerator(profile);
    return this.runProbes('FNG', profile.userAgentId, [
      ...checkGenerator.checks,
      ...checkGenerator.createSessionChecks(),
    ]);
  }

  override runOverTime(profile: IFingerprintProfile, sessionProfiles: IFingerprintProfile[]) {
    if (!sessionProfiles.length) {
      throw new Error('sessionProfiles must not be empty');
    }
    const checkGenerator = new CheckGenerator(profile, sessionProfiles);
    return this.runProbes(
      'FNG',
      profile.userAgentId,
      checkGenerator.checks,
      sessionProfiles.length,
    );
  }
}
