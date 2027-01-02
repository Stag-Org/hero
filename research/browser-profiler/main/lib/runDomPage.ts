import Axios from 'axios';
import domWaitUntilFinishedUrl from './domWaitUntilFinishedUrl';

export default async function runDomPage(
  url: string,
  start: () => Promise<unknown>,
  stop: () => void | Promise<void>,
  timeoutMs = 120_000,
): Promise<void> {
  const endpoint = domWaitUntilFinishedUrl(url);
  const controller = new AbortController();
  let timer: NodeJS.Timeout;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('DOM page timed out')), timeoutMs);
  });
  try {
    // Subscribe first. A failed navigation must also cancel the outstanding request.
    await Promise.race([
      deadline,
      Promise.all([
        Axios.get(endpoint, { signal: controller.signal }),
        Promise.resolve().then(start),
      ]),
    ]);
  } finally {
    clearTimeout(timer);
    controller.abort();
    await stop();
  }
}
