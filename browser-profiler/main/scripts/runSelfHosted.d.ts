import '../env';
/**
 * The self-hosted alternative to runBrowserstack + runBrowserstackDoms.
 *
 * Instead of renting browsers from BrowserStack, it drives real Chrome on machines you control. Each
 * machine runs only Chrome and a matching chromedriver (see browser-profiler/self-hosted/); this
 * script can run anywhere that has this repo built and browser-profile-data cloned next to it.
 *
 *   SELENIUM_URLS="http://localhost:9515 http://203.0.113.7:9515" \
 *     pnpm --filter @stag-org/unblocked-browser-profiler run profile:self-hosted
 *
 * For each URL it:
 *   1. opens Chrome and works out the OS and Chrome version from the browser itself
 *      (e.g. windows-11--chrome-159-0), or uses OS_ID if you set it
 *   2. runs the full DoubleAgent assignment and saves profiles/<userAgentId>/ (only plugins missing there)
 *   3. runs the DOM assignment again and saves profiled-doms/browserstack/<userAgentId>--headed-selenium/,
 *      the same two outputs, in the same places, as the BrowserStack scripts
 *   4. records the browser's user agent in real-user-agents' browserstack/userAgents.json, which
 *      importBrowserstackUserAgents fills when BrowserStack is used
 *
 * MACHINE_NAME=<name> profiles a further machine of a user agent that already has a profile: the profile goes to
 * profiles/<userAgentId>@<name>/, which DoubleAgent merges with the others into its probes, and steps 3 and 4 are
 * skipped (the emulator data keeps using the main profile).
 */
export default function runSelfHosted(): Promise<void>;
/** Maps chromedriver's OS name and version (e.g. "Windows NT" 10.0.26100, "Mac OS X" 15.5.0) to an OS id. */
export declare function toOsId(name: string, version: string): string;
