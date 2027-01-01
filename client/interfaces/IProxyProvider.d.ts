import { IUpstreamProxyExitCheck } from '@stag-org/unblocked-specification/plugin/IEmulationProfile';
/**
 * How a session went for its proxy.
 * - ok: the session worked.
 * - proxy-error: the proxy could not be reached or refused the connection (Hero reports this itself).
 * - blocked: a website blocked or challenged the session (the caller reports this).
 * - exit-mismatch: the proxy's exit IP failed the exit check (Hero reports this itself).
 */
export type IProxyOutcome = 'ok' | 'proxy-error' | 'blocked' | 'exit-mismatch';
export interface IProxyTags {
    /** ISO 3166-1 alpha-2 country code the proxy should exit in (eg, US). Used by the exit check. */
    country?: string;
    /** residential, mobile, isp or datacenter. The exit check rejects hosting networks for the first three. */
    kind?: string;
    [tag: string]: string | undefined;
}
export interface IProxyAcquireOptions {
    /** Only proxies whose tags have all of these values. */
    tags?: IProxyTags;
    /**
     * Requests with the same key (an account, for example) get the same proxy for as long as it is
     * healthy. With a gateway entry, the key also becomes the provider's session id, so it keeps the
     * same exit IP where the provider supports sticky sessions.
     */
    stickyKey?: string;
    /** Stops waiting for a free proxy. */
    signal?: AbortSignal;
}
/** One session's hold on a proxy. Release it when the session closes. */
export interface IProxyLease {
    /** The proxy url, with credentials: give it to a session, never to a log. */
    readonly url: string;
    /** Names the proxy without its credentials: safe to log. */
    readonly name: string;
    readonly tags: Readonly<IProxyTags>;
    /** Set when the provider wants the session to check where the proxy exits before its first page. */
    readonly exitCheck?: IUpstreamProxyExitCheck;
    report(outcome: IProxyOutcome): void;
    release(): void;
    /** Called after a session passed `exitCheck`. */
    exitVerified?(): void;
}
/**
 * Anything that hands out proxies, one lease per session. `ProxyPool` is the built-in provider; any
 * object with an `acquire` method can take its place in `new Hero({ upstreamProxyUrl })`.
 */
export interface IProxyProvider {
    acquire(options?: IProxyAcquireOptions): Promise<IProxyLease>;
}
