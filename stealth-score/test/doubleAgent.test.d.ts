/**
 * Scores Hero with DoubleAgent (this repository's own detector) against real Chrome of the same version, as
 * collected from real machines (Stag-Org/browser-profile-data). The control (the same Chrome binary started
 * plainly on this machine) is scored too, so a difference counts against Hero only when the control doesn't
 * have it: what any browser on a Linux runner shows (codecs, TLS cipher order, its own user agent) isn't
 * Hero's.
 *
 * Opt-in: set HERO_STEALTH_SCORE=1. Needs (see stealth-score/README.md):
 * - DoubleAgent's four host names resolving to 127.0.0.1, and its certificate (double-agent/collect/certs);
 * - a clone of Stag-Org/browser-profile-data next to this repository, or DA_PROFILES_DATA_DIR.
 *
 * Output: the public summary (counts and ids of new failures) is printed and written to doubleagent-summary.txt
 * in the reports folder; the full report (every flagged probe with expected and actual values) goes to
 * doubleagent-report.json there. The folder is gitignored and never uploaded.
 */
import '../lib/doubleAgentEnv';
