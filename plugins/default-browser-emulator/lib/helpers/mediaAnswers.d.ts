import type { Args as MediaCapabilitiesArgs } from '../../injected-scripts/mediaCapabilities';
import { IDataCodecs } from '../../interfaces/IBrowserData';
/**
 * Turns the media answers a real browser gave DoubleAgent (browser-codecs: "supported=true;smooth=true;
 * powerEfficient=false" by test name, "true"/"false" for WebCodecs) into the mediaCapabilities script's arguments, by
 * codec family. Returns undefined when the data has none (emulator data built before #269).
 */
export default function mediaAnswers(codecs: IDataCodecs | undefined): MediaCapabilitiesArgs | undefined;
