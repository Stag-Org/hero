import { IChallengeDetectionInput, IChallengeDetector, IDetectedChallenge } from '@stag-org/unblocked-specification/agent/browser/IChallenge';
import { IVendorChallengeSignals } from './challengeSignals';
/**
 * Cloudflare's interstitial ("Just a moment...", Managed Challenge) and its Turnstile widget.
 */
export default class CloudflareChallengeDetector implements IChallengeDetector {
    private readonly signals;
    readonly id = "cloudflare";
    constructor(signals?: IVendorChallengeSignals);
    detect(input: IChallengeDetectionInput): IDetectedChallenge | null;
}
export declare function isChallengeDocument(document: IChallengeDetectionInput['document'], signals: IVendorChallengeSignals): boolean;
