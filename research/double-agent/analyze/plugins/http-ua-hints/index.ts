import { DiffGradient } from '@double-agent/analyze/lib/scorers';
import { PositiveMatcher } from '@double-agent/analyze/lib/matchers';
import Plugin from '@double-agent/analyze/lib/Plugin';
import IProfile from '@double-agent/collect-http-ua-hints/interfaces/IProfile';
import CheckGenerator from './lib/CheckGenerator';

export default class HttpUaHints extends Plugin {
  initialize(profiles: IProfile[]) {
    const checks: any[] = [];
    for (const [profileIndex, profile] of profiles.entries()) {
      const checkGenerator = new CheckGenerator(profile);
      checks.push(...this.fromProfile(profileIndex, checkGenerator.checks));
    }

    this.initializeProbes({
      layerKey: 'UAH',
      layerName: 'User Agent Hints',
      checks,
      profiles,
      matcher: PositiveMatcher,
      scorer: DiffGradient,
    });
  }

  override runIndividual(profile: any) {
    const checkGenerator = new CheckGenerator(profile);
    return this.runProbes('UAH', profile.userAgentId, checkGenerator.checks);
  }
}
