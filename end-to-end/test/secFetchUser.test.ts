import * as http from 'http';
import { AddressInfo } from 'net';
import { Helpers, Hero } from '@stag-org/hero-testing';

// Chrome sends Sec-Fetch-User: ?1 on a navigation only while the page has a user activation: within 5 seconds of a
// click on that page. A navigation a script starts with no click, or on a page that a click opened, has none (#268).
const requests: { url: string; secFetchUser?: string }[] = [];

function handler(req: http.IncomingMessage, res: http.ServerResponse): void {
  const url = new URL(req.url!, 'http://localhost');
  if (url.pathname === '/favicon.ico') {
    res.end();
    return;
  }
  requests.push({
    url: req.url!,
    secFetchUser: req.headers['sec-fetch-user'] as string | undefined,
  });
  res.setHeader('content-type', 'text/html');
  if (url.pathname === '/button') {
    res.end(
      `<button id="go" style="width:200px;height:80px" onclick="location.href = '/next?from=button'">Go</button>`,
    );
  } else if (url.pathname === '/script') {
    res.end(
      `<p>script</p><script>setTimeout(() => { location.href = '/next?from=script' }, 100)</script>`,
    );
  } else if (url.pathname === '/link') {
    res.end(`<a id="go" href="/script">Next</a>`);
  } else {
    res.end('<p>next</p>');
  }
}

let httpsUrl: string;
let httpUrl: string;
beforeAll(async () => {
  // the browser emulator applies Chrome's recorded header orders to https documents
  httpsUrl = (await Helpers.runHttpsServer(handler, true)).baseUrl;
  // Chrome itself (no MITM) rejects the test certificate, so it gets a plain http page on localhost, which Chrome
  // treats as secure and sends the Sec-Fetch headers to
  const server = http.createServer(handler);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  Helpers.onClose(() => new Promise<void>(resolve => server.close(() => resolve())), true);
  httpUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
});
afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

async function nextPageRequest(hero: Hero, from: string): Promise<{ secFetchUser?: string }> {
  await hero.waitForLocation('change');
  await hero.waitForPaintingStable();
  const request = requests.find(x => x.url === `/next?from=${from}`);
  expect(request).toBeTruthy();
  return request!;
}

describe.each([
  ['with the browser emulator', () => httpsUrl, {}],
  ['from Chrome itself (no MITM)', () => httpUrl, { disableMitm: true }],
])('Sec-Fetch-User %s', (_name, baseUrl, options) => {
  beforeEach(() => {
    requests.length = 0;
  });

  it('is sent on a navigation that a click handler starts', async () => {
    const hero = new Hero(options);
    Helpers.needsClosing.push(hero);
    await hero.goto(`${baseUrl()}/button`);
    await hero.waitForPaintingStable();
    await hero.click(hero.document.querySelector('#go'));
    expect((await nextPageRequest(hero, 'button')).secFetchUser).toBe('?1');
  });

  it('is not sent on a navigation that a script starts with no click', async () => {
    const hero = new Hero(options);
    Helpers.needsClosing.push(hero);
    await hero.goto(`${baseUrl()}/script`);
    expect((await nextPageRequest(hero, 'script')).secFetchUser).toBeUndefined();
  });

  it('is not sent on a navigation that a script starts on a page a click opened', async () => {
    const hero = new Hero(options);
    Helpers.needsClosing.push(hero);
    await hero.goto(`${baseUrl()}/link`);
    await hero.waitForPaintingStable();
    await hero.click(hero.document.querySelector('#go'));
    await hero.waitForLocation('change');
    expect((await nextPageRequest(hero, 'script')).secFetchUser).toBeUndefined();
  });
});
