import { DiffGradient } from '@double-agent/analyze/lib/scorers';
import { PositiveMatcher } from '@double-agent/analyze/lib/matchers';
import Plugin from '@double-agent/analyze/lib/Plugin';
import BaseCheck from '@double-agent/analyze/lib/checks/BaseCheck';
import BooleanCheck from '@double-agent/analyze/lib/checks/BooleanCheck';
import StringCheck from '@double-agent/analyze/lib/checks/StringCheck';
import ISpeechProfile from '@double-agent/collect-browser-speech/interfaces/IProfile';

/**
 * speechSynthesis.getVoices() lists the operating system's voices: macOS has well over a hundred, Windows a few
 * "Microsoft ..." ones, and Chrome on a Linux server none. Each voice must be one the reference has, with the same
 * language and flags, and the reference's voices must be there.
 */
export default class BrowserSpeech extends Plugin {
  initialize(allProfiles: ISpeechProfile[]) {
    const profiles = allProfiles.filter(x => this.isMeasured(x));
    const checks: any[] = [];
    for (const [profileIndex, profile] of profiles.entries()) {
      checks.push(...this.fromProfile(profileIndex, createChecks(profile)));
    }

    this.initializeProbes({
      layerKey: 'SPC',
      layerName: 'Speech Voices',
      checks,
      profiles,
      matcher: PositiveMatcher,
      scorer: DiffGradient,
    });
  }

  // without the https page's answer, its voices aren't known: that isn't an empty list
  override isMeasured(profile: ISpeechProfile): boolean {
    return !!profile.data?.https;
  }

  override runIndividual(profile: ISpeechProfile) {
    return this.runProbes('SPC', profile.userAgentId, createChecks(profile), undefined, {
      extraCheckKey: check => (check.meta.path.startsWith('voice:') ? check.meta.path : undefined),
    });
  }
}

export function createChecks(profile: ISpeechProfile): BaseCheck[] {
  const { userAgentId } = profile;
  // the http page's voices aren't saved on every machine, so only https is compared
  const voices = profile.data?.https?.voices ?? [];
  const checks: BaseCheck[] = [
    new BooleanCheck({ userAgentId }, { path: 'voices.any' }, voices.length > 0),
  ];
  for (const voice of voices) {
    checks.push(
      new StringCheck(
        { userAgentId },
        { path: `voice:${voice.name}` },
        `lang=${voice.lang};local=${voice.localService};default=${voice.default}`,
      ),
    );
  }
  return checks;
}
