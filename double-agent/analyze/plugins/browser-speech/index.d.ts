import Plugin from '@double-agent/analyze/lib/Plugin';
import BaseCheck from '@double-agent/analyze/lib/checks/BaseCheck';
import ISpeechProfile from '@double-agent/collect-browser-speech/interfaces/IProfile';
/**
 * speechSynthesis.getVoices() lists the operating system's voices: macOS has well over a hundred, Windows a few
 * "Microsoft ..." ones, and Chrome on a Linux server none. Each voice must be one the reference has, with the same
 * language and flags, and the reference's voices must be there.
 */
export default class BrowserSpeech extends Plugin {
    initialize(profiles: ISpeechProfile[]): void;
    runIndividual(profile: ISpeechProfile): import("@double-agent/analyze/lib/Plugin").IResultFlag[];
}
export declare function createChecks(profile: ISpeechProfile): BaseCheck[];
