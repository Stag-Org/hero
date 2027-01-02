"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MemoryCookieStore = exports.BrowserCookieStore = void 0;
const tough_cookie_1 = require("tough-cookie");
const url_1 = require("url");
class BrowserCookieStore {
    constructor(browserContext) {
        this.browserContext = browserContext;
    }
    async getCookieHeader(url, sameSiteContext) {
        const jar = new tough_cookie_1.CookieJar(null, { rejectPublicSuffixes: false });
        const store = jar.store;
        // Chrome lists cookies in creation order. Keep it, since equal-length paths sort by creation time.
        const creation = Date.now() - 60e3;
        let index = 0;
        // read Chrome's list directly: BrowserContext.getCookies reports a cookie without a SameSite attribute as
        // None, but Chrome treats it as Lax
        const { cookies } = await this.browserContext.browser.devtoolsSession.send('Storage.getCookies', { browserContextId: this.browserContext.id }, this.browserContext);
        for (const cookie of cookies) {
            // Direct requests have no top-level partition key. Never flatten a
            // partitioned cookie into the ordinary jar.
            if (cookie.partitionKey || cookie.partitionKeyOpaque)
                continue;
            index += 1;
            await store.putCookie(toToughCookie({
                name: cookie.name,
                value: cookie.value,
                domain: cookie.domain,
                path: cookie.path,
                secure: cookie.secure,
                httpOnly: cookie.httpOnly,
                sameSite: cookie.sameSite,
                expires: cookie.expires === -1 || cookie.session ? undefined : String(cookie.expires),
            }, new Date(creation + index)));
        }
        return await jar.getCookieString(url.href, { sameSiteContext, http: true });
    }
    async storeSetCookies(url, setCookies, sameSiteContext) {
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
                        expires: expiryTime === undefined || expiryTime === Infinity
                            ? undefined
                            : new Date(Math.max(expiryTime, 1e3)),
                    },
                ]);
            }
            catch (error) {
                // Chrome can reject a single field which the local parser accepts.
                // Keep transport and browser lifecycle errors observable.
                if (!(error instanceof Error) || !/invalid cookie fields/i.test(error.message))
                    throw error;
            }
        }
    }
    getCookies() {
        return this.browserContext.getCookies();
    }
}
exports.BrowserCookieStore = BrowserCookieStore;
class MemoryCookieStore {
    constructor(cookies) {
        this.jar = new tough_cookie_1.CookieJar(null, { rejectPublicSuffixes: false });
        let index = 0;
        const creation = Date.now() - 60e3;
        for (const cookie of cookies ?? []) {
            if (!cookie.domain && !cookie.url)
                continue;
            index += 1;
            void this.jar.store.putCookie(toToughCookie(cookie, new Date(creation + index)));
        }
    }
    getCookieHeader(url, sameSiteContext) {
        return this.jar.getCookieString(url.href, { sameSiteContext, http: true });
    }
    async storeSetCookies(url, setCookies, sameSiteContext) {
        for (const setCookie of setCookies) {
            const cookie = parseOrdinaryCookie(setCookie);
            if (!cookie)
                continue;
            await this.jar.setCookie(cookie, url.href, {
                sameSiteContext,
                http: true,
                ignoreError: true,
            });
        }
    }
    async getCookies() {
        const serialized = await this.jar.serialize();
        const now = Date.now();
        return serialized.cookies
            .map(x => tough_cookie_1.Cookie.fromJSON(x))
            .filter((x) => !!x && (x.expiryTime() ?? Infinity) > now)
            .map(cookie => {
            const expiryTime = cookie.expiryTime();
            return {
                name: cookie.key,
                value: cookie.value,
                domain: cookie.hostOnly ? cookie.domain : `.${cookie.domain}`,
                path: cookie.path,
                secure: cookie.secure,
                httpOnly: cookie.httpOnly,
                sameSite: toChromeSameSite(cookie.sameSite) ?? 'Lax',
                expires: expiryTime === undefined || expiryTime === Infinity
                    ? undefined
                    : new Date(expiryTime).toISOString(),
            };
        });
    }
}
exports.MemoryCookieStore = MemoryCookieStore;
/**
 * The cookies a set of Set-Cookie headers would store for a url (domain, path, secure and SameSite rules
 * applied). Expired cookies are included: they delete a stored cookie.
 */
function parseSetCookies(url, setCookies, sameSiteContext) {
    const jar = new tough_cookie_1.CookieJar(null, { rejectPublicSuffixes: false });
    const cookies = [];
    for (const header of setCookies) {
        const parsed = parseOrdinaryCookie(header);
        if (!parsed)
            continue;
        const cookie = jar.setCookieSync(parsed, url.href, {
            sameSiteContext,
            http: true,
            ignoreError: true,
        });
        if (cookie)
            cookies.push(cookie);
    }
    return cookies;
}
function parseOrdinaryCookie(header) {
    const cookie = tough_cookie_1.Cookie.parse(header);
    if (!cookie || cookie.extensions?.some(x => /^partitioned(?:\s*=|$)/i.test(x.trim())))
        return;
    cookie.sameSite ??= 'lax';
    return cookie;
}
function toToughCookie(cookie, creation) {
    let domain = cookie.domain;
    let hostOnly = false;
    if (!domain && cookie.url) {
        domain = new url_1.URL(cookie.url).hostname;
        hostOnly = true;
    }
    else if (domain && !domain.startsWith('.')) {
        hostOnly = true;
    }
    domain = domain?.replace(/^\./, '');
    let expires = 'Infinity';
    if (cookie.expires && cookie.expires !== '-1') {
        const asNumber = Number(cookie.expires);
        const date = Number.isNaN(asNumber)
            ? new Date(cookie.expires)
            : new Date(asNumber > 1e10 ? asNumber : asNumber * 1e3);
        if (!Number.isNaN(date.getTime()))
            expires = date;
    }
    return new tough_cookie_1.Cookie({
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
function toChromeSameSite(sameSite) {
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
//# sourceMappingURL=DirectRequestCookies.js.map