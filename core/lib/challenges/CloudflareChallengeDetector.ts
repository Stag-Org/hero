import {
  IChallengeDetectionInput,
  IChallengeDetector,
  IDetectedChallenge,
} from '@stag-org/unblocked-specification/agent/browser/IChallenge';
import challengeSignals, { IVendorChallengeSignals } from './challengeSignals';

/**
 * Cloudflare's interstitial ("Just a moment...", Managed Challenge) and its Turnstile widget.
 */
export default class CloudflareChallengeDetector implements IChallengeDetector {
  public readonly id = 'cloudflare';

  constructor(private readonly signals: IVendorChallengeSignals = challengeSignals.cloudflare) {}

  public detect(input: IChallengeDetectionInput): IDetectedChallenge | null {
    if (isChallengeDocument(input.document, this.signals)) {
      return { vendor: this.id, kind: 'interstitial' };
    }
    const widgetFrame = input.frames.find(frame =>
      this.signals.widgetFrameUrls.some(pattern => pattern.test(frame.url)),
    );
    if (widgetFrame) {
      return { vendor: this.id, kind: 'widget', frameId: widgetFrame.frameId };
    }
    return null;
  }
}

export function isChallengeDocument(
  document: IChallengeDetectionInput['document'],
  signals: IVendorChallengeSignals,
): boolean {
  if (!document) return false;
  for (const [name, value] of Object.entries(document.headers ?? {})) {
    const lowerName = name.toLowerCase();
    const values = (Array.isArray(value) ? value : [value]).map(x => String(x).toLowerCase());
    for (const signal of signals.documentHeaders) {
      if (signal.name === lowerName && values.some(x => signal.values.includes(x))) return true;
    }
  }
  if (signals.bodyStatusCodes.includes(document.statusCode) && document.body) {
    return signals.bodyMarkers.some(marker => document.body.includes(marker));
  }
  return false;
}
