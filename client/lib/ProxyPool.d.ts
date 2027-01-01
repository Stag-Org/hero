import { EventEmitter } from 'events';
import { inspect } from 'util';
import { IProxyAcquireOptions, IProxyLease, IProxyOutcome, IProxyProvider, IProxyTags } from '../interfaces/IProxyProvider';
export interface IProxyUrlContext {
    /**
     * An id for this session at the provider: the hashed sticky key when the request has one, so the
     * same key keeps the same exit IP, otherwise random. Letters and digits only.
     */
    sessionKey: string;
    stickyKey?: string;
    tags: Readonly<IProxyTags>;
}
export interface IProxyPoolEntry {
    /**
     * The proxy url: http, https, socks5 or socks5h, with credentials if it needs them. For a provider
     * gateway that takes a session id in the username, write `{session}` where it goes, or give a
     * function that builds the url for each session.
     */
    url: string | ((context: IProxyUrlContext) => string);
    /** Names the proxy in stats, events and errors. Defaults to the url without its password. */
    name?: string;
    tags?: IProxyTags;
    /** For the random strategy: how often this proxy is picked relative to the others. Default 1. */
    weight?: number;
    /** Overrides the pool's maxSessionsPerProxy for this proxy. */
    maxSessions?: number;
}
export interface IProxyCandidate {
    readonly name: string;
    readonly tags: Readonly<IProxyTags>;
    readonly weight: number;
    readonly activeSessions: number;
    readonly lastAcquiredAt?: number;
}
export type IProxyStrategy = 'round-robin' | 'random' | 'least-recently-used' | ((candidates: readonly IProxyCandidate[], request: IProxyAcquireOptions) => IProxyCandidate);
export interface IProxyPoolOptions {
    proxies: (string | IProxyPoolEntry)[];
    /** How a proxy is picked among the healthy ones with a free slot. Default round-robin. */
    strategy?: IProxyStrategy;
    /** Most sessions one proxy serves at a time. Default no limit. */
    maxSessionsPerProxy?: number;
    /** Consecutive failures (proxy-error or blocked) that send a proxy to rest. Default 3. */
    failureThreshold?: number;
    /** How long a proxy first rests. Each repeat doubles it, up to maxCooldownMs. Default 60 s. */
    cooldownMs?: number;
    /** Longest rest. Default 30 minutes. */
    maxCooldownMs?: number;
    /**
     * Shortens each rest by a random part of up to this fraction (0 to 1), so proxies that failed
     * together don't all return together. Default 0.25.
     */
    cooldownJitter?: number;
    /** When no proxy is free: wait for one, or throw. Default wait. */
    whenExhausted?: 'wait' | 'throw';
    /** Longest wait for a free proxy before acquire throws. 0 waits for ever. Default 60 s. */
    acquireTimeoutMs?: number;
    /**
     * Check where a proxy exits before its session opens a page: its country against its `country` tag,
     * and, for `kind` residential, mobile or isp, that it does not exit from a hosting network. A failed
     * check rests the proxy at once. Core needs an IP database for this (ULX_GEOIP_DB, ULX_GEOIP_ASN_DB).
     * - first-use (or true): on a proxy's first session, and again after each rest.
     * - every-session: on every session. Use it for gateways, where each session can exit elsewhere.
     */
    verifyExit?: boolean | 'first-use' | 'every-session';
}
export type IProxyState = 'available' | 'resting';
export interface IProxyStats {
    name: string;
    tags: IProxyTags;
    state: IProxyState;
    activeSessions: number;
    leases: number;
    successes: number;
    proxyErrors: number;
    blocked: number;
    exitMismatches: number;
    consecutiveFailures: number;
    timesRested: number;
    restingUntil?: Date;
    lastAcquiredAt?: Date;
}
export interface IProxyPoolEvents {
    /** A proxy was sent to rest. */
    retired: {
        proxy: string;
        reason: IProxyOutcome;
        restMs: number;
        restingUntil: Date;
    };
    /** A proxy came back from rest. */
    restored: {
        proxy: string;
    };
}
export declare class ProxyPoolError extends Error {
    readonly code: 'ERR_PROXY_POOL_EXHAUSTED' | 'ERR_PROXY_POOL_NO_MATCH' | 'ERR_PROXY_POOL_CLOSED';
    constructor(message: string, code: 'ERR_PROXY_POOL_EXHAUSTED' | 'ERR_PROXY_POOL_NO_MATCH' | 'ERR_PROXY_POOL_CLOSED');
}
declare class PoolProxy implements IProxyCandidate {
    readonly entry: IProxyPoolEntry;
    readonly name: string;
    readonly tags: Readonly<IProxyTags>;
    readonly weight: number;
    readonly maxSessions: number;
    activeSessions: number;
    lastAcquiredAt?: number;
    acquisitionOrder: number;
    state: IProxyState;
    restingUntil?: number;
    restTimer?: NodeJS.Timeout;
    cooldownLevel: number;
    consecutiveFailures: number;
    needsExitCheck: boolean;
    counts: {
        leases: number;
        successes: number;
        proxyErrors: number;
        blocked: number;
        exitMismatches: number;
        timesRested: number;
    };
    constructor(entry: IProxyPoolEntry, name: string, maxSessions: number);
    get hasFreeSlot(): boolean;
    buildUrl(context: IProxyUrlContext): string;
}
declare const kReport: unique symbol;
declare const kRelease: unique symbol;
/**
 * Hands out upstream proxies, one per session, and rests the ones that fail.
 *
 * A session keeps its proxy for life: rotating means each new session can get another proxy. The pool
 * lives in this client process and sees only its own sessions.
 *
 * ```js
 * const pool = new ProxyPool({ proxies: ['http://user:pass@proxy-1:8000', 'socks5://proxy-2:1080'] });
 * const hero = new Hero({ upstreamProxyUrl: pool });
 * ```
 */
export default class ProxyPool extends EventEmitter implements IProxyProvider {
    #private;
    constructor(options: IProxyPoolOptions);
    /**
     * Leases a proxy for one session. Waits for a free one when all are resting or full, unless the pool
     * was created with `whenExhausted: 'throw'`.
     */
    acquire(options?: IProxyAcquireOptions): Promise<IProxyLease>;
    /** Each proxy's state and counts. Names only: no credentials. */
    stats(): IProxyStats[];
    /** Stops the rest timers and rejects pending acquires. Leases already out stay usable. */
    close(): void;
    on<K extends keyof IProxyPoolEvents>(event: K, listener: (event: IProxyPoolEvents[K]) => void): this;
    once<K extends keyof IProxyPoolEvents>(event: K, listener: (event: IProxyPoolEvents[K]) => void): this;
    off<K extends keyof IProxyPoolEvents>(event: K, listener: (event: IProxyPoolEvents[K]) => void): this;
    emit<K extends keyof IProxyPoolEvents>(event: K, data: IProxyPoolEvents[K]): boolean;
    [inspect.custom](): string;
    [kReport](proxy: PoolProxy, outcome: IProxyOutcome): void;
    [kRelease](proxy: PoolProxy): void;
}
/**
 * Names a proxy url without its credentials: scheme, username, host and port. The password never
 * appears.
 */
export declare function redactProxyUrl(url: string): string;
export {};
