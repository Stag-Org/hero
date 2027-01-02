import { DiffGradient } from '@double-agent/analyze/lib/scorers';
import { PositiveMatcher } from '@double-agent/analyze/lib/matchers';
import Plugin from '@double-agent/analyze/lib/Plugin';
import ITlsClienthelloProfile from '@double-agent/collect-tls-clienthello/interfaces/IProfile';
import CheckGenerator from './lib/CheckGenerator';

export default class TlsClienthello extends Plugin {
  initialize(profiles: ITlsClienthelloProfile[]) {
    const checks: any[] = [];
    for (const [profileIndex, profile] of profiles.entries()) {
      const checkGenerator = new CheckGenerator(profile);
      checks.push(...this.fromProfile(profileIndex, checkGenerator.checks));
    }

    this.initializeProbes({
      layerKey: 'CLH',
      layerName: 'Client Hello',
      // description: 'Checks that the browser agent supports the ${title} codecs found in a default installation`',
      checks,
      profiles,
      matcher: PositiveMatcher,
      scorer: DiffGradient,
    });
  }

  override runIndividual(profile: any) {
    const checkGenerator = new CheckGenerator(profile);
    return this.runProbes('CLH', profile.userAgentId, checkGenerator.checks, undefined, {
      // an extension no reference sends, by name
      extraCheckKey: check =>
        check.meta.path === 'clientHello.extensions.decimal' ? check.signature : undefined,
    });
  }
}
