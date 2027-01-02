import { DiffGradient } from '@double-agent/analyze/lib/scorers';
import { PositiveMatcher } from '@double-agent/analyze/lib/matchers';
import Plugin from '@double-agent/analyze/lib/Plugin';
import ICodecProfile from '@double-agent/collect-browser-codecs/interfaces/IProfile';
import StringCheck from '@double-agent/analyze/lib/checks/StringCheck';
import CheckGenerator, { timedOut } from './lib/CheckGenerator';

export default class BrowserCodecs extends Plugin {
  initialize(profiledProfiles: ICodecProfile[]) {
    const videoChecks: any[] = [];
    const audioChecks: any[] = [];
    const mediaChecks: any[] = [];
    for (const [profileIndex, profile] of profiledProfiles.entries()) {
      const checkGenerator = new CheckGenerator(profile);
      videoChecks.push(...this.fromProfile(profileIndex, checkGenerator.videoChecks));
      audioChecks.push(...this.fromProfile(profileIndex, checkGenerator.audioChecks));
      mediaChecks.push(...this.fromProfile(profileIndex, checkGenerator.mediaChecks));
    }

    this.initializeProbes({
      layerKey: 'VCD',
      layerName: 'Video Codecs',
      // description: 'Checks that the browser agent supports the ${title} codecs found in a default installation`',
      checks: videoChecks,
      profiles: profiledProfiles,
      matcher: PositiveMatcher,
      scorer: DiffGradient,
    });

    this.initializeProbes({
      layerKey: 'ACD',
      layerName: 'Audio Codecs',
      // description: 'Compares mime types and clock rates.',
      checks: audioChecks,
      profiles: profiledProfiles,
      matcher: PositiveMatcher,
      scorer: DiffGradient,
    });

    this.initializeProbes({
      layerKey: 'MED',
      layerName: 'Media Capabilities',
      checks: mediaChecks,
      profiles: profiledProfiles,
      matcher: PositiveMatcher,
      scorer: DiffGradient,
    });
  }

  override runIndividual(profile: any) {
    const checkGenerator = new CheckGenerator(profile);
    return [
      ...this.runProbes('VCD', profile.userAgentId, checkGenerator.videoChecks),
      ...this.runProbes('ACD', profile.userAgentId, checkGenerator.audioChecks),
      ...this.runProbes('MED', profile.userAgentId, checkGenerator.mediaChecks, undefined, {
        // probes saved from a reference whose query timed out
        ignoreProbe: probe => probe.checkName === StringCheck.name && probe.args[0] === timedOut,
      }),
    ];
  }
}
