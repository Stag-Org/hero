import { DiffGradient } from '@double-agent/analyze/lib/scorers';
import { PositiveMatcher } from '@double-agent/analyze/lib/matchers';
import Plugin from '@double-agent/analyze/lib/Plugin';
import ITcpProfile from '@double-agent/collect/plugins/tcp/interfaces/IProfile';
import CheckGenerator from './lib/CheckGenerator';

export default class TcpPlugin extends Plugin {
  initialize(profiles: ITcpProfile[]) {
    const ttlChecks: any[] = [];
    const winChecks: any[] = [];
    const optionChecks: any[] = [];
    for (const [profileIndex, profile] of profiles.entries()) {
      const checkGenerator = new CheckGenerator(profile);
      ttlChecks.push(...this.fromProfile(profileIndex, checkGenerator.ttlChecks));
      winChecks.push(...this.fromProfile(profileIndex, checkGenerator.winChecks));
      optionChecks.push(...this.fromProfile(profileIndex, checkGenerator.optionChecks));
    }

    this.initializeProbes({
      layerKey: 'TTL',
      layerName: 'Time-to-Live',
      // description: 'Checks that the browser agent supports the ${title} codecs found in a default installation`',
      checks: ttlChecks,
      matcher: PositiveMatcher,
      scorer: DiffGradient,
    });

    this.initializeProbes({
      layerKey: 'WNS',
      layerName: 'Window Size',
      // description: 'Checks that the browser agent supports the ${title} codecs found in a default installation`',
      checks: winChecks,
      matcher: PositiveMatcher,
      scorer: DiffGradient,
    });

    this.initializeProbes({
      layerKey: 'TOP',
      layerName: 'TCP Options',
      checks: optionChecks,
      matcher: PositiveMatcher,
      scorer: DiffGradient,
    });
  }

  override runIndividual(profile: any) {
    const checkGenerator = new CheckGenerator(profile);
    return [
      ...this.runProbes('TTL', profile.userAgentId, checkGenerator.ttlChecks),
      ...this.runProbes('WNS', profile.userAgentId, checkGenerator.winChecks),
      ...this.runProbes('TOP', profile.userAgentId, checkGenerator.optionChecks),
    ];
  }
}
