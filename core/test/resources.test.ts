import { Helpers } from '@stag-org/hero-testing';
import Resolvable from '@stag-org/commons/lib/Resolvable';
import { defaultBrowserEngine } from '@stag-org/default-browser-emulator';
import ConnectionToHeroClient from '../connections/ConnectionToHeroClient';
import Core, { Session } from '../index';
import { stringToRegex as mitmStringToRegex } from '@stag-org/unblocked-agent-mitm/handlers/RequestSession';
import { stringToRegex } from '../lib/Tab';

let connection: ConnectionToHeroClient;
beforeAll(() => {
  const core = new Core();
  connection = core.addConnection();
  Helpers.onClose(() => connection.disconnect(), true);
});
afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

test('loads http2 resources', async () => {
  // no longer supported in chrome 106
  const isPushEnabled = Number(defaultBrowserEngine!.version.major) < 106;

  const server = await Helpers.runHttp2Server((req, res) => {
    if (req.url === '/img.png') {
      // NOTE: chrome will still request this even though it's pushed
      return res.destroy();
    }
    if (isPushEnabled) {
      res.stream.pushStream(
        {
          ':path': '/img.png',
          ':method': 'GET',
        },
        (err, pushStream) => {
          pushStream.respond({
            ':status': 200,
            'content-type': 'image/png',
            'content-length': Buffer.byteLength(Helpers.getLogo()),
          });
          pushStream.end(Helpers.getLogo());
        },
      );
    } else {
      expect(() =>
        res.stream.pushStream(
          {
            ':path': '/img.png',
            ':method': 'GET',
          },
          (err, pushStream) => {
            pushStream.respond({
              ':status': 200,
              'content-type': 'image/png',
              'content-length': Buffer.byteLength(Helpers.getLogo()),
            });
            pushStream.end(Helpers.getLogo());
          },
        ),
      ).toThrow();
    }
    res.stream.respond({
      ':status': 200,
      'content-type': 'text/html',
    });
    res.stream.end(`<html><body><img src='/img.png'/></body></html>`);
  });

  const meta = await connection.createSession();
  const tab = Session.getTab(meta);
  const session = Session.get(meta.sessionId);
  Helpers.needsClosing.push(session!);
  await tab!.goto(server.url);
  await tab!.waitForLoad('DomContentLoaded');

  if (isPushEnabled) {
    const resources = await tab!.waitForResources({ url: /.*\/img.png/ });
    expect(resources).toHaveLength(1);
    expect(resources[0].type).toBe('Image');
  }
  await session!.close();
});

test('fetches what a 103 Early Hints response preloads, as Chrome does (#259)', async () => {
  let hintedBeforeFinalResponse = false;
  let sentFinalResponse = false;
  const server = await Helpers.runHttp2Server((req, res) => {
    if (req.url === '/hinted.js') {
      if (!sentFinalResponse) hintedBeforeFinalResponse = true;
      res.stream.respond({ ':status': 200, 'content-type': 'application/javascript' });
      res.stream.end('window.hinted = true;');
      return;
    }
    if (req.url !== '/') {
      res.stream.respond({ ':status': 404 });
      res.stream.end();
      return;
    }
    res.stream.additionalHeaders({
      ':status': 103,
      link: '</hinted.js>; rel=preload; as=script',
    });
    // the final response comes later, as from a server that is still rendering the page
    setTimeout(() => {
      // the session may be closed by now (the test is over)
      if (res.stream.destroyed || res.stream.closed) return;
      sentFinalResponse = true;
      res.stream.respond({ ':status': 200, 'content-type': 'text/html' });
      res.stream.end(`<html><body><script src="/hinted.js"></script></body></html>`);
    }, 500);
  });

  const meta = await connection.createSession();
  const tab = Session.getTab(meta);
  const session = Session.get(meta.sessionId);
  Helpers.needsClosing.push(session!);
  await tab!.goto(server.url);
  await tab!.waitForLoad('DomContentLoaded');

  // Chrome fetched the script while the page was still on its way. (It may fetch it again for the script tag: plain
  // Chrome does too, here, because it doesn't reuse a preload from a site whose certificate errors it ignores.)
  expect(hintedBeforeFinalResponse).toBe(true);
  const resources = await tab!.waitForResources({ url: /.*\/hinted.js/ });
  expect(resources.length).toBeGreaterThanOrEqual(1);
  await expect(tab!.getJsValue('window.hinted', { world: 'main' })).resolves.toBe(true);
  await session!.close();
});

test('records a single resource for failed mitm requests', async () => {
  const meta = await connection.createSession();
  const session = Session.get(meta.sessionId);
  Helpers.needsClosing.push(session!);
  const tab = Session.getTab(meta);

  const waitForEmptyKeyCheck = new Resolvable<void>();
  const didEmit = new Resolvable<void>();
  const originalEmit = tab!.page.emit.bind(tab!.page);
  // @ts-ignore
  jest.spyOn(tab.page.networkManager, 'emit').mockImplementation((evt, args) => {
    // eslint-disable-next-line promise/always-return,promise/catch-or-return,@typescript-eslint/no-floating-promises
    waitForEmptyKeyCheck.promise.then(() => {
      originalEmit(evt as any, args);
    });
    if (evt === 'resource-loaded') didEmit.resolve();
    return true;
  });
  const goToPromise = tab!.goto(`http://localhost:2344/not-there`);

  await expect(goToPromise).rejects.toThrow();
  // @ts-ignore
  const mitmErrorsByUrl = session.resources.mitmErrorsByUrl;
  expect(mitmErrorsByUrl.get(`http://localhost:2344/not-there`)).toHaveLength(1);
  expect(session!.resources.getForTab(meta.tabId!)).toHaveLength(1);
  expect([...session!.resources.browserRequestIdToResources.keys()]).toHaveLength(0);
  waitForEmptyKeyCheck.resolve();
  await didEmit.promise;
  await new Promise(setImmediate);

  const resource = session!.resources
    .getForTab(meta.tabId!)
    .find(x => x.url === `http://localhost:2344/not-there`);
  expect(resource).toBeTruthy();
  expect([...session!.resources.browserRequestIdToResources.keys()].length).toBeGreaterThanOrEqual(
    1,
  );
  await session!.close();
});

test('should convert a url with special chars into a valid regex', () => {
  const regexp = stringToRegex('https://fonts.com?family=Open+Sans:300,300i');
  expect('https://fonts.com?family=Open+Sans:300,300i'.match(regexp)).toBeTruthy();
});

test('should convert a url with wildcards into a valid regex', () => {
  const regexp = stringToRegex('https://www.skyscanner.com/g/conductor/v1/fps3/search/*');
  expect('https://www.skyscanner.com/g/conductor/v1/fps3/search/1234'.match(regexp)).toBeTruthy();
});

test.each([
  ['core', stringToRegex],
  ['mitm', mitmStringToRegex],
])('%s url patterns take a * anywhere as a wildcard (#195)', (_name, toRegex) => {
  const middle = toRegex('https://site.test/api/*/items');
  expect(middle.test('https://site.test/api/v2/items')).toBe(true);
  expect(middle.test('https://site.test/api/items')).toBe(false);

  const leading = toRegex('*.site.test/');
  expect(leading.test('https://cdn.site.test/a.js')).toBe(true);
  expect(leading.test('https://cdnXsite.test/a.js')).toBe(false);

  const trailing = toRegex('https://site.test/search/*');
  expect(trailing.test('https://site.test/search/1234')).toBe(true);
  expect(trailing.test('https://site.test/other')).toBe(false);

  // the rest is literal
  expect(toRegex('https://site.test/a+b?c=1').test('https://site.test/a+b?c=1')).toBe(true);
  expect(toRegex('https://site.test/a.b').test('https://site.test/aXb')).toBe(false);
});
