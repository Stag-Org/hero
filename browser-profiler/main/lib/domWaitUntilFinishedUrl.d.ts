/**
 * The URL that answers once a browser-dom-environment page has saved its dump. It waits on the page's own name: the
 * worker and iframe pages save under theirs, so waiting on the window's let the browser close before a worker had
 * saved, and local DOM profiles had no worker dumps (#271).
 */
export default function domWaitUntilFinishedUrl(pageUrl: string): string;
