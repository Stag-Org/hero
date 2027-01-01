/**
 * Throws unless a client may open the url in a tab: an http, https, data or about:blank url, or any url when the
 * operator sets HeroCore.allowAnyNavigationScheme (or ULX_ALLOW_ANY_NAVIGATION_SCHEME).
 */
export declare function assertNavigationAllowed(url: string): void;
