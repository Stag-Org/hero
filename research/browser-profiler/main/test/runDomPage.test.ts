import { requireBrowserMatch } from '../lib/getStableChromeVersions';
import Axios from 'axios';
import runDomPage from '../lib/runDomPage';

const url = 'https://example.invalid/browser-dom-environment/load-shared-worker';
afterEach(() => {
  vi.restoreAllMocks();
});

test('a stalled completion request is aborted before teardown', async () => {
  const stop = vi.fn();
  vi.spyOn(Axios, 'get').mockImplementation(
    (_url, options) =>
      new Promise((_, reject) => {
        options.signal.addEventListener('abort', () => reject(new Error('aborted')));
      }),
  );
  await expect(runDomPage(url, async () => {}, stop, 5)).rejects.toThrow('DOM page timed out');
  expect(stop).toHaveBeenCalledOnce();
});

test('navigation failure cancels the request and stops the browser', async () => {
  const stop = vi.fn();
  const get = vi.spyOn(Axios, 'get').mockImplementation(() => new Promise(() => {}));
  await expect(
    runDomPage(
      url,
      async () => {
        throw new Error('navigation');
      },
      stop,
    ),
  ).rejects.toThrow('navigation');
  expect(get.mock.calls[0][1].signal.aborted).toBe(true);
  expect(stop).toHaveBeenCalledOnce();
});

test('a requested version outside the supported window fails before any work', () => {
  const versions = [{ id: 'chrome-158-0' }, { id: 'chrome-157-0' }];
  expect(() => requireBrowserMatch(versions, 'chrome-130')).toThrow('BROWSER_ID=chrome-130');
  expect(requireBrowserMatch(versions, 'chrome-157')).toEqual([versions[1]]);
  expect(requireBrowserMatch(versions)).toEqual(versions);
});
