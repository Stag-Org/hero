import IHttpHeaders from '../net/IHttpHeaders';
/**
 * What a challenge detector sees: a tab's main document response and its frames.
 */
export interface IChallengeDetectionInput {
    /** null until the tab has loaded a main document */
    document: {
        url: string;
        statusCode: number;
        headers: IHttpHeaders;
        /** The start of the response body (at most 64 KB), decoded as text. Empty if unknown. */
        body: string;
    } | null;
    frames: {
        frameId: number;
        parentFrameId?: number;
        url: string;
    }[];
}
export type IChallengeKind = 'interstitial' | 'widget';
export interface IDetectedChallenge {
    vendor: string;
    kind: IChallengeKind;
    /** The frame holding a widget. */
    frameId?: number;
}
/**
 * Recognises a challenge (an interstitial such as "Just a moment..." or an embedded widget such as Cloudflare
 * Turnstile). Register custom detectors with `Core.challengeDetectors`.
 */
export interface IChallengeDetector {
    readonly id: string;
    detect(input: IChallengeDetectionInput): IDetectedChallenge | null;
}
export type IChallengeOutcome = 'passed' | 'failed' | 'timeout';
export interface IChallengeResult {
    vendor: string;
    kind: IChallengeKind;
    outcome: IChallengeOutcome;
    url: string;
    detectedAt: number;
    durationMs: number;
    /** Whether Hero clicked a widget checkbox (at most once). */
    didClick: boolean;
    /** "hero" when Hero handled it, "handler" when Core.onChallenge did. */
    handledBy: 'hero' | 'handler';
}
