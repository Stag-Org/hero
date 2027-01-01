# HTTP Requests

> `hero.request()` fetches a url without a browser tab, with the session's identity: the same TLS ClientHello, HTTP/2 settings, headers (in Chrome's order), cookies and upstream proxy as the session's Chrome.

A browser is the expensive way to fetch a page. Many jobs need it only to get through a first page and collect cookies, and can then fetch the remaining urls with plain HTTP requests, as long as those requests still look like they come from the same browser. A plain HTTP client gives itself away at once: its TLS ClientHello, HTTP/2 settings and header order are not Chrome's.

`hero.request()` sends the request from Core through the same network stack the session's browser uses:

- **TLS**: the emulator's ClientHello (the Go MITM socket), the same one the browser's connections use.
- **HTTP/2**: Chrome's SETTINGS and window size from the emulator data, and cookies sent as separate fields as Chrome does.
- **Headers**: the headers Chrome sends for a navigation or a `fetch()`, in the order recorded for that Chrome version and protocol: user agent and client hints of the session, `sec-fetch-*`, `Referer` under Chrome's default policy, `Accept-Language` from the session locale, `priority` on HTTP/2.
- **Cookies**: with a browser, the browser's own cookie jar: cookies set by a page are sent, and cookies a response sets are visible to the next page load. A `browserless` session keeps a jar in Core. SameSite, Secure, domain and path rules apply.
- **Proxy and connections**: the session's `upstreamProxyUrl` (or a lease from a [proxy pool](../PROXY.md)), its DNS settings, and the same connection pool as the browser, so requests to one origin share a connection.
- **Records**: every request, and every redirect it follows, is stored as a resource in the session database.

No JavaScript runs and no subresources load. Sites that check the browser with scripts (most bot challenges) still need the browser.

## Usage

```js
import Hero from '@stag-org/hero';

const hero = new Hero();
// load once in the browser: pass any checks, collect cookies
await hero.goto('https://shop.example.com/');

// then fetch the rest without the browser
for (const url of productUrls) {
  const response = await hero.request(url, { referrer: 'https://shop.example.com/' });
  console.log(response.status, response.text().length);
}

// an API call, as fetch() from the page would make it
const api = await hero.request('https://shop.example.com/api/cart', {
  mode: 'fetch',
  referrer: 'https://shop.example.com/',
});
console.log(api.json());
await hero.close();
```

A session that never needs Chrome can skip launching it:

```js
const hero = new Hero({ mode: 'browserless' });
const page = await hero.request('https://www.example.com/');
```

A `browserless` session still runs the network setup a browser session runs when it opens: the upstream proxy exit check, and the timezone and language from the exit IP if they are configured.

### hero.request _(url, init?)_ {#request}

#### **Arguments**:

- url `string`. An http or https url.
- init `object`. Optional:
  - method `string`. Defaults to `GET`.
  - headers `Record<string, string>`. Extra headers, or values that replace Hero's (eg, `content-type`, `accept`). Hero still orders them, and always sets the user agent, client hints, `sec-fetch-*`, `cookie` and `content-length` itself.
  - body `string | Buffer`.
  - mode `'navigate' | 'fetch'`. `navigate` (default) requests like Chrome loading a page: as if the user typed the url, or clicked a link on the `referrer` page. `fetch` requests like `fetch()` called by a script on the `referrer` page (on the requested origin if there's no referrer).
  - referrer `string`. The page the request comes from. Sets `Referer`, `Origin` and `sec-fetch-site`, and which SameSite cookies are sent.
  - redirect `'follow' | 'manual'`. `follow` (default) follows up to 20 redirects like Chrome (a 303, or a 301/302 after a POST, continues as a GET). `manual` returns the redirect response.
  - timeoutMs `number`. For the whole request, redirects included. Defaults to 60 seconds.

#### **Returns**: `Promise<HttpResponse>`

- id `number`. The resource id in the session database.
- requestedUrl `string`, url `string` (after redirects), redirectChain `string[]`.
- status `number`, statusText `string`, ok `boolean`.
- headers `Record<string, string | string[]>`, and `header(name)` to read one without regard to case.
- body `Buffer`, decoded from gzip, deflate, br or zstd (zstd needs Node.js 22.15 or newer). `text()` and `json()` read it.
- protocol `'h2' | 'http/1.1'`, remoteAddress `string`.

Errors from the upstream proxy carry the same codes as page loads (`ERR_UPSTREAM_PROXY_CONNECT`, `ERR_UPSTREAM_PROXY_EXIT`), so a proxy pool lease reports them.

## Cost

`ULX_MITM_ALLOW_INSECURE=true node end-to-end/benchmark/requestVsBrowser.js 100` loads 100 pages from a local HTTP/2 server, each with a stylesheet, a script and an image, once with `hero.goto` (waiting for DOMContentLoaded) and once with `hero.request` in a browserless session, each in its own process. Memory is the peak resident memory of the Node.js process plus every process it started (Chrome), sampled every 100 ms; summing RSS counts pages that Chrome's processes share more than once, so the browser figure is an upper bound.

| 100 pages | Time | Peak memory |
| --- | --- | --- |
| Browser (`hero.goto`, Chrome 158 headless, launch included) | 6.2 s | 1.8 GB |
| `hero.request` (browserless) | 0.27 s | 160 MB |

Measured on Linux x64, 4 vCPUs, Node.js 22.23, December 2026. The local server takes the network out of the picture: against a real site, both get slower by the network time, and the browser also by the subresources it loads.

## Limits

- No JavaScript, no subresources, no DOM. Use the browser for pages that need them.
- The body is returned whole, not streamed.
- No HTTP/3, like Chrome behind a proxy. See the [HTTP/3 decision](../decisions/http3.md).
- Requests are not attached to a tab, so `tab.waitForResource()` does not see them. They are in the session database (resources table, with the id the response returns).
