/**
 * The workers of each runtime Hero runs on, from the local DOM profiles (`browser-dom-environment--https-<kind>--1`):
 * Linux, and each macOS version whose local profile has its workers (#305). Pages on macOS get their polyfill from
 * the BrowserStack references; workers only have local profiles.
 */
export default function getFoundationWorkerDoms(forBrowserId: string, profilesDir: string): {
    [operatingSystemId: string]: {
        [workerKind: string]: any;
    };
};
