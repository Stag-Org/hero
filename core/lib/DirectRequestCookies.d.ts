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
export declare class BrowserCookieStore implements IDirectRequestCookieStore {
    private readonly browserContext;
    constructor(browserContext: BrowserContext);
    getCookieHeader(url: URL, sameSiteContext: ISameSiteContext): Promise<string>;
    storeSetCookies(url: URL, setCookies: string[], sameSiteContext: ISameSiteContext): Promise<void>;
    getCookies(): Promise<ICookie[]>;
}
export declare class MemoryCookieStore implements IDirectRequestCookieStore {
    private readonly jar;
    constructor(cookies?: ICookie[]);
    getCookieHeader(url: URL, sameSiteContext: ISameSiteContext): Promise<string>;
    storeSetCookies(url: URL, setCookies: string[], sameSiteContext: ISameSiteContext): Promise<void>;
    getCookies(): Promise<ICookie[]>;
}
