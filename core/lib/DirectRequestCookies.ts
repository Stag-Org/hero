import { Cookie, CookieJar } from 'tough-cookie';
import { URL } from 'url';
import { ICookie } from '@stag-org/unblocked-specification/agent/net/ICookie';
import BrowserContext from '@stag-org/unblocked-agent/lib/BrowserContext';

export type ISameSiteContext = 'strict' | 'lax' | 'none';

/**
 * The cookies `hero.request()` sends and stores. With a browser, they are the browser's own cookies, so a page
 * load and a request share them both ways. A browserless session keeps them in memory.
 */
export interface IDirectRequestCookieStore {
  getCookieHeader(url: URL, sameSiteContext: ISameSiteContext): Promise<string>;
  storeSetCookies(url: URL, setCookies: string[], sameSiteContext: ISameSiteContext): Promise<void>;
  getCookies(): Promise<ICookie[]>;
}

export class BrowserCookieStore implements IDirectRequestCookieStore {
  constructor(private readonly browserContext: BrowserContext) {}

  public async getCookieHeader(url: URL, sameSiteContext: ISameSiteContext): Promise<string> {
    const jar = new CookieJar(null, { rejectPublicSuffixes: false });
    const store = jar.store;
    // Chrome lists cookies in creation order. Keep it, since equal-length paths sort by creation time.
    const creation = Date.now() - 60e3;
    let index = 0;
    // read Chrome's list directly: BrowserContext.getCookies reports a cookie without a SameSite attribute as
    // None, but Chrome treats it as Lax
    const { cookies } = await this.browserContext.browser.devtoolsSession.send(
      'Storage.getCookies',
      { browserContextId: this.browserContext.id },
      this.browserContext,
    );
    for (const cookie of cookies) {
      // Direct requests have no top-level partition key. Never flatten a
      // partitioned cookie into the ordinary jar.
      if (cookie.partitionKey || cookie.partitionKeyOpaque) continue;
      index += 1;
      await store.putCookie(
        toToughCookie(
          {
            name: cookie.name,
            value: cookie.value,
            domain: cookie.domain,
            path: cookie.path,
            secure: cookie.secure,
            httpOnly: cookie.httpOnly,
            sameSite: cookie.sameSite,
            expires: cookie.expires === -1 || cookie.session ? undefined : String(cookie.expires),
          },
          new Date(creation + index),
        ),
      );
    }
    return await jar.getCookieString(url.href, { sameSiteContext, http: true });
  }

  public async storeSetCookies(
    url: URL,
    setCookies: string[],
    sameSiteContext: ISameSiteContext,
  ): Promise<void> {
    const cookies = parseSetCookies(url, setCookies, sameSiteContext);
    for (const cookie of cookies) {
      const expiryTime = cookie.expiryTime();
      const sameSite = toChromeSameSite(cookie.sameSite);
      try {
        await this.browserContext.addCookies([
          {
            name: cookie.key,
            value: cookie.value,
            // a host-only cookie is set by url without a domain
            domain: cookie.hostOnly ? undefined : (cookie.domain ?? undefined),
            url: `${url.protocol}//${url.host}${cookie.path ?? '/'}`,
            path: cookie.path ?? undefined,
            secure: cookie.secure,
            httpOnly: cookie.httpOnly,
            sameSite,
            // an expired cookie deletes the browser's copy
            expires:
              expiryTime === undefined || expiryTime === Infinity
                ? undefined
                : new Date(Math.max(expiryTime, 1e3)),
          },
        ]);
      } catch (error) {
        // Chrome can reject a single field which the local parser accepts.
        // Keep transport and browser lifecycle errors observable.
        if (!(error instanceof Error) || !/invalid cookie fields/i.test(error.message)) throw error;
      }
    }
  }

  public getCookies(): Promise<ICookie[]> {
    return this.browserContext.getCookies();
  }
}

export class MemoryCookieStore implements IDirectRequestCookieStore {
  private readonly jar = new CookieJar(null, { rejectPublicSuffixes: false });

  constructor(cookies?: ICookie[]) {
    let index = 0;
    const creation = Date.now() - 60e3;
    for (const cookie of cookies ?? []) {
      if (!cookie.domain && !cookie.url) continue;
      index += 1;
      void this.jar.store.putCookie(toToughCookie(cookie, new Date(creation + index)));
    }
  }

  public getCookieHeader(url: URL, sameSiteContext: ISameSiteContext): Promise<string> {
    return this.jar.getCookieString(url.href, { sameSiteContext, http: true });
  }

  public async storeSetCookies(
    url: URL,
    setCookies: string[],
    sameSiteContext: ISameSiteContext,
  ): Promise<void> {
    for (const setCookie of setCookies) {
      const cookie = parseOrdinaryCookie(setCookie);
      if (!cookie) continue;
      await this.jar.setCookie(cookie, url.href, {
        sameSiteContext,
        http: true,
        ignoreError: true,
      });
    }
  }

  public async getCookies(): Promise<ICookie[]> {
    const serialized = await this.jar.serialize();
    const now = Date.now();
    return serialized.cookies
      .map(x => Cookie.fromJSON(x))
      .filter((x): x is Cookie => !!x && (x.expiryTime() ?? Infinity) > now)
      .map(cookie => {
        const expiryTime = cookie.expiryTime();
        return <ICookie>{
          name: cookie.key,
          value: cookie.value,
          domain: cookie.hostOnly ? cookie.domain : `.${cookie.domain}`,
          path: cookie.path,
          secure: cookie.secure,
          httpOnly: cookie.httpOnly,
          sameSite: toChromeSameSite(cookie.sameSite) ?? 'Lax',
          expires:
            expiryTime === undefined || expiryTime === Infinity
              ? undefined
              : new Date(expiryTime).toISOString(),
        };
      });
  }
}

/**
 * The cookies a set of Set-Cookie headers would store for a url (domain, path, secure and SameSite rules
 * applied). Expired cookies are included: they delete a stored cookie.
 */
function parseSetCookies(
  url: URL,
  setCookies: string[],
  sameSiteContext: ISameSiteContext,
): Cookie[] {
  const jar = new CookieJar(null, { rejectPublicSuffixes: false });
  const cookies: Cookie[] = [];
  for (const header of setCookies) {
    const parsed = parseOrdinaryCookie(header);
    if (!parsed) continue;
    const cookie = jar.setCookieSync(parsed, url.href, {
      sameSiteContext,
      http: true,
      ignoreError: true,
    });
    if (cookie) cookies.push(cookie);
  }
  return cookies;
}

function parseOrdinaryCookie(header: string): Cookie | undefined {
  const cookie = Cookie.parse(header);
  if (!cookie || cookie.extensions?.some(x => /^partitioned(?:\s*=|$)/i.test(x.trim()))) return;
  cookie.sameSite ??= 'lax';
  return cookie;
}

function toToughCookie(cookie: ICookie, creation: Date): Cookie {
  let domain = cookie.domain;
  let hostOnly = false;
  if (!domain && cookie.url) {
    domain = new URL(cookie.url).hostname;
    hostOnly = true;
  } else if (domain && !domain.startsWith('.')) {
    hostOnly = true;
  }
  domain = domain?.replace(/^\./, '');
  let expires: Date | 'Infinity' = 'Infinity';
  if (cookie.expires && cookie.expires !== '-1') {
    const asNumber = Number(cookie.expires);
    const date = Number.isNaN(asNumber)
      ? new Date(cookie.expires)
      : new Date(asNumber > 1e10 ? asNumber : asNumber * 1e3);
    if (!Number.isNaN(date.getTime())) expires = date;
  }
  return new Cookie({
    key: cookie.name,
    value: cookie.value,
    domain,
    hostOnly,
    path: cookie.path ?? '/',
    secure: cookie.secure ?? false,
    httpOnly: cookie.httpOnly ?? false,
    // like Chrome, a cookie without a SameSite attribute is Lax
    sameSite: cookie.sameSite?.toLowerCase() ?? 'lax',
    expires,
    creation,
  });
}

function toChromeSameSite(sameSite: string | undefined): ICookie['sameSite'] | undefined {
  switch (sameSite?.toLowerCase()) {
    case 'strict':
      return 'Strict';
    case 'lax':
      return 'Lax';
    case 'none':
      return 'None';
    default:
      return undefined;
  }
}
