import { DiffGradient } from '@double-agent/analyze/lib/scorers';
import { PositiveMatcher } from '@double-agent/analyze/lib/matchers';
import Plugin from '@double-agent/analyze/lib/Plugin';
import ITcpProfile from '@double-agent/collect/plugins/tcp/interfaces/IProfile';
import CheckGenerator, { expectedTcpValues, IExpectedTcpValues } from './lib/CheckGenerator';

export default class TcpPlugin extends Plugin {
  initialize(profiles: ITcpProfile[]) {
    const ttlChecks: any[] = [];
    const winChecks: any[] = [];
    const optionChecks: any[] = [];
    // what each user agent's references sent is allowed too, not only the operating system's defaults (#220)
    const referencesByUserAgentId = new Map<string, ITcpProfile[]>();
    for (const profile of profiles) {
      const list = referencesByUserAgentId.get(profile.userAgentId) ?? [];
      list.push(profile);
      referencesByUserAgentId.set(profile.userAgentId, list);
    }
    const expectedByUserAgentId = new Map<string, IExpectedTcpValues>();
    for (const [userAgentId, references] of referencesByUserAgentId) {
      expectedByUserAgentId.set(userAgentId, expectedTcpValues(userAgentId, references));
    }
    for (const [profileIndex, profile] of profiles.entries()) {
      const checkGenerator = new CheckGenerator(
        profile,
        expectedByUserAgentId.get(profile.userAgentId),
      );
      ttlChecks.push(...this.fromProfile(profileIndex, checkGenerator.ttlChecks));
      winChecks.push(...this.fromProfile(profileIndex, checkGenerator.winChecks));
      optionChecks.push(...this.fromProfile(profileIndex, checkGenerator.optionChecks));
    }

    this.initializeProbes({
      layerKey: 'TTL',
      layerName: 'Time-to-Live',
      // description: 'Checks that the browser agent supports the ${title} codecs found in a default installation`',
      checks: ttlChecks,
      profiles,
      matcher: PositiveMatcher,
      scorer: DiffGradient,
    });

    this.initializeProbes({
      layerKey: 'WNS',
      layerName: 'Window Size',
      // description: 'Checks that the browser agent supports the ${title} codecs found in a default installation`',
      checks: winChecks,
      profiles,
      matcher: PositiveMatcher,
      scorer: DiffGradient,
    });

    this.initializeProbes({
      layerKey: 'TOP',
      layerName: 'TCP Options',
      checks: optionChecks,
      profiles,
      matcher: PositiveMatcher,
      scorer: DiffGradient,
    });
  }

  override runIndividual(profile: any) {
    // scored against the same allowed values the probes were made with
    const checkGenerator = new CheckGenerator(profile, {
      ttl: this.expectedFromProbes('ttl', profile.userAgentId),
      windowSizes: this.expectedFromProbes('wns', profile.userAgentId),
      options: this.expectedFromProbes('top', profile.userAgentId),
    });
    return [
      ...this.runProbes('TTL', profile.userAgentId, checkGenerator.ttlChecks),
      ...this.runProbes('WNS', profile.userAgentId, checkGenerator.winChecks),
      // the pcap fallback doesn't read the SYN's options: nothing to compare
      ...(profile.data.options
        ? this.runProbes('TOP', profile.userAgentId, checkGenerator.optionChecks)
        : []),
    ];
  }

  private expectedFromProbes<T>(layerKey: string, userAgentId: string): T[] {
    const layer = this.layers.find(x => x.key === layerKey);
    if (!layer) return [];
    for (const bucket of this.probeBuckets) {
      if (bucket.layerId !== layer.id) continue;
      if (bucket.userAgentIds.length && !bucket.userAgentIds.includes(userAgentId)) continue;
      for (const probe of bucket.probes) {
        const [expectedValues] = probe.args;
        if (Array.isArray(expectedValues)) return expectedValues;
      }
    }
    return [];
  }
}
