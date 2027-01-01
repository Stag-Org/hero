import type { Args as MediaTypesArgs } from '../../injected-scripts/mediaTypes';
import { IDataCodecs } from '../../interfaces/IBrowserData';
/**
 * Turns the media types a real browser could play and record for DoubleAgent (browser-codecs audioSupport and
 * videoSupport) into the mediaTypes script's arguments (#282). Returns undefined when the data has none.
 */
export default function mediaTypes(codecs: IDataCodecs | undefined): MediaTypesArgs | undefined;
