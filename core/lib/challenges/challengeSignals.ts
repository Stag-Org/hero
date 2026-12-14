/**
 * What identifies a challenge, per vendor. These change as vendors change their pages: keep every signal here.
 *
 * A detector matches a document when ANY of its document signals match, and a widget when a frame's url matches.
 */
export interface IVendorChallengeSignals {
  /** A response header (lower case) and the values that mark a challenge document. */
  documentHeaders: { name: string; values: string[] }[];
  /** Status codes for which body markers count. */
  bodyStatusCodes: number[];
  /** Text in the body of a challenge document (only checked for bodyStatusCodes). */
  bodyMarkers: string[];
  /** Urls of frames that hold a challenge widget. */
  widgetFrameUrls: RegExp[];
  /** Fields a widget fills (in the page that embeds it) once it is solved. */
  widgetResponseSelectors: string[];
}

const challengeSignals: { [vendor: string]: IVendorChallengeSignals } = {
  cloudflare: {
    documentHeaders: [{ name: 'cf-mitigated', values: ['challenge'] }],
    bodyStatusCodes: [403, 429, 503],
    bodyMarkers: ['/cdn-cgi/challenge-platform/', 'window._cf_chl_opt', 'cf-browser-verification'],
    widgetFrameUrls: [/^https:\/\/challenges\.cloudflare\.com\/cdn-cgi\/challenge-platform\//],
    widgetResponseSelectors: [
      'input[name="cf-turnstile-response"]',
      'input[name="cf_challenge_response"]',
    ],
  },
};

export default challengeSignals;
