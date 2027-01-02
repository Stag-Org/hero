import { createHash, randomBytes } from 'crypto';
import { EventEmitter } from 'events';
import { inspect } from 'util';
import { IUpstreamProxyExitCheck } from '@stag-org/unblocked-specification/plugin/IEmulationProfile';
import {
  IProxyAcquireOptions,
  IProxyLease,
  IProxyOutcome,
  IProxyProvider,
  IProxyTags,
} from '../interfaces/IProxyProvider';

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

export type IProxyStrategy =
  | 'round-robin'
  | 'random'
  | 'least-recently-used'
  | ((candidates: readonly IProxyCandidate[], request: IProxyAcquireOptions) => IProxyCandidate);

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
  retired: { proxy: string; reason: IProxyOutcome; restMs: number; restingUntil: Date };
  /** A proxy came back from rest. */
  restored: { proxy: string };
}

export class ProxyPoolError extends Error {
  constructor(
    message: string,
    readonly code: 'ERR_PROXY_POOL_EXHAUSTED' | 'ERR_PROXY_POOL_NO_MATCH' | 'ERR_PROXY_POOL_CLOSED',
  ) {
    super(message);
    this.name = 'ProxyPoolError';
  }
}

const exitCheckedKinds = new Set(['residential', 'mobile', 'isp']);

interface IPendingAcquire {
  options: IProxyAcquireOptions;
  resolve: (lease: IProxyLease) => void;
  reject: (error: Error) => void;
  timer?: NodeJS.Timeout;
  onAbort?: () => void;
}

class PoolProxy implements IProxyCandidate {
  readonly name: string;
  readonly tags: Readonly<IProxyTags>;
  readonly weight: number;
  readonly maxSessions: number;
  activeSessions = 0;
  lastAcquiredAt?: number;
  acquisitionOrder = 0;
  state: IProxyState = 'available';
  restingUntil?: number;
  restTimer?: NodeJS.Timeout;
  cooldownLevel = 0;
  consecutiveFailures = 0;
  needsExitCheck = true;
  counts = {
    leases: 0,
    successes: 0,
    proxyErrors: 0,
    blocked: 0,
    exitMismatches: 0,
    timesRested: 0,
  };

  constructor(
    readonly entry: IProxyPoolEntry,
    name: string,
    maxSessions: number,
  ) {
    this.name = name;
    this.tags = Object.freeze({ ...entry.tags });
    this.weight = entry.weight ?? 1;
    this.maxSessions = entry.maxSessions ?? maxSessions;
  }

  get hasFreeSlot(): boolean {
    return this.activeSessions < this.maxSessions;
  }

  buildUrl(context: IProxyUrlContext): string {
    const { url } = this.entry;
    if (typeof url === 'function') return url(context);
    return url.replace(/\{session\}/g, context.sessionKey);
  }
}

class ProxyLease implements IProxyLease {
  readonly exitCheck?: IUpstreamProxyExitCheck;
  #url: string;
  readonly #restsAtAcquisition: number;
  #isReleased = false;

  get url(): string {
    return this.#url;
  }

  get name(): string {
    return this.proxy.name;
  }

  get tags(): Readonly<IProxyTags> {
    return this.proxy.tags;
  }

  constructor(
    private readonly pool: ProxyPool,
    private readonly proxy: PoolProxy,
    url: string,
    exitCheck: IUpstreamProxyExitCheck | undefined,
  ) {
    this.#url = url;
    this.#restsAtAcquisition = proxy.counts.timesRested;
    if (exitCheck) this.exitCheck = exitCheck;
  }

  report(outcome: IProxyOutcome): void {
    this.pool[kReport](this.proxy, outcome);
  }

  release(): void {
    if (this.#isReleased) return;
    this.#isReleased = true;
    this.pool[kRelease](this.proxy);
  }

  exitVerified(): void {
    if (this.exitCheck && this.proxy.counts.timesRested === this.#restsAtAcquisition) {
      this.proxy.needsExitCheck = false;
    }
  }

  toJSON(): unknown {
    return { name: this.name, tags: this.tags };
  }

  [inspect.custom](): string {
    return `ProxyLease { name: ${JSON.stringify(this.name)} }`;
  }
}

const kReport = Symbol('report');
const kRelease = Symbol('release');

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
  readonly #proxies: PoolProxy[];
  readonly #strategy: IProxyStrategy;
  readonly #failureThreshold: number;
  readonly #cooldownMs: number;
  readonly #maxCooldownMs: number;
  readonly #cooldownJitter: number;
  readonly #whenExhausted: 'wait' | 'throw';
  readonly #acquireTimeoutMs: number;
  readonly #verifyExit: false | 'first-use' | 'every-session';
  readonly #stickyProxies = new Map<string, PoolProxy>();
  readonly #pending: IPendingAcquire[] = [];
  #roundRobinIndex = 0;
  #acquisitionOrder = 0;
  #isClosed = false;

  constructor(options: IProxyPoolOptions) {
    super();
    if (!options?.proxies?.length) throw new Error('ProxyPool needs at least one proxy.');
    const maxSessions = options.maxSessionsPerProxy ?? Infinity;
    if (!(maxSessions >= 1)) throw new Error('maxSessionsPerProxy must be 1 or more.');

    this.#strategy = options.strategy ?? 'round-robin';
    this.#failureThreshold = Math.max(1, options.failureThreshold ?? 3);
    this.#cooldownMs = options.cooldownMs ?? 60e3;
    this.#maxCooldownMs = Math.max(this.#cooldownMs, options.maxCooldownMs ?? 30 * 60e3);
    this.#cooldownJitter = Math.min(1, Math.max(0, options.cooldownJitter ?? 0.25));
    this.#whenExhausted = options.whenExhausted ?? 'wait';
    this.#acquireTimeoutMs = options.acquireTimeoutMs ?? 60e3;
    const verifyExit = options.verifyExit === true ? 'first-use' : options.verifyExit;
    this.#verifyExit = verifyExit || false;

    const names = new Set<string>();
    this.#proxies = options.proxies.map((proxy, index) => {
      const entry = typeof proxy === 'string' ? { url: proxy } : proxy;
      if (!entry?.url) throw new Error(`Proxy ${index + 1} has no url.`);
      let name =
        entry.name ??
        (typeof entry.url === 'string' ? redactProxyUrl(entry.url) : `proxy-${index + 1}`);
      if (names.has(name)) name = `${name}#${index + 1}`;
      names.add(name);
      return new PoolProxy(entry, name, maxSessions);
    });
  }

  /**
   * Leases a proxy for one session. Waits for a free one when all are resting or full, unless the pool
   * was created with `whenExhausted: 'throw'`.
   */
  public acquire(options: IProxyAcquireOptions = {}): Promise<IProxyLease> {
    if (this.#isClosed) {
      return Promise.reject(
        new ProxyPoolError('The proxy pool is closed.', 'ERR_PROXY_POOL_CLOSED'),
      );
    }
    if (options.signal?.aborted) {
      return Promise.reject(options.signal.reason ?? new Error('The operation was aborted'));
    }
    const matching = this.#proxies.filter(x => matchesTags(x, options.tags));
    if (!matching.length) {
      return Promise.reject(
        new ProxyPoolError(
          `No proxy in the pool has the tags ${JSON.stringify(options.tags)}.`,
          'ERR_PROXY_POOL_NO_MATCH',
        ),
      );
    }

    let lease: IProxyLease | null;
    try {
      lease = this.#tryAcquire(options);
    } catch (error) {
      return Promise.reject(error);
    }
    if (lease) return Promise.resolve(lease);

    if (this.#whenExhausted === 'throw') {
      return Promise.reject(this.#exhaustedError(options));
    }

    return new Promise<IProxyLease>((resolve, reject) => {
      const pending: IPendingAcquire = { options, resolve, reject };
      const fail = (error: Error): void => {
        this.#removePending(pending);
        reject(error);
      };
      if (this.#acquireTimeoutMs > 0) {
        pending.timer = setTimeout(
          () => fail(this.#exhaustedError(options)),
          this.#acquireTimeoutMs,
        );
      }
      const signal = options.signal;
      if (signal) {
        pending.onAbort = () => fail(signal.reason ?? new Error('The operation was aborted'));
        signal.addEventListener('abort', pending.onAbort, { once: true });
      }
      this.#pending.push(pending);
      if (this.#pending.length === 1) for (const proxy of this.#proxies) proxy.restTimer?.ref?.();
    });
  }

  /** Each proxy's state and counts. Names only: no credentials. */
  public stats(): IProxyStats[] {
    return this.#proxies.map(proxy => ({
      name: proxy.name,
      tags: { ...proxy.tags },
      state: proxy.state,
      activeSessions: proxy.activeSessions,
      ...proxy.counts,
      consecutiveFailures: proxy.consecutiveFailures,
      restingUntil: proxy.restingUntil ? new Date(proxy.restingUntil) : undefined,
      lastAcquiredAt: proxy.lastAcquiredAt ? new Date(proxy.lastAcquiredAt) : undefined,
    }));
  }

  /** Stops the rest timers and rejects pending acquires. Leases already out stay usable. */
  public close(): void {
    this.#isClosed = true;
    for (const proxy of this.#proxies) clearTimeout(proxy.restTimer);
    for (const pending of [...this.#pending]) {
      this.#removePending(pending);
      pending.reject(new ProxyPoolError('The proxy pool is closed.', 'ERR_PROXY_POOL_CLOSED'));
    }
  }

  public override on<K extends keyof IProxyPoolEvents>(
    event: K,
    listener: (event: IProxyPoolEvents[K]) => void,
  ): this {
    return super.on(event, listener);
  }

  public override once<K extends keyof IProxyPoolEvents>(
    event: K,
    listener: (event: IProxyPoolEvents[K]) => void,
  ): this {
    return super.once(event, listener);
  }

  public override off<K extends keyof IProxyPoolEvents>(
    event: K,
    listener: (event: IProxyPoolEvents[K]) => void,
  ): this {
    return super.off(event, listener);
  }

  public override emit<K extends keyof IProxyPoolEvents>(
    event: K,
    data: IProxyPoolEvents[K],
  ): boolean {
    return super.emit(event, data);
  }

  [inspect.custom](): string {
    return `ProxyPool { proxies: ${this.#proxies.length} }`;
  }

  [kReport](proxy: PoolProxy, outcome: IProxyOutcome): void {
    if (outcome === 'ok') {
      proxy.counts.successes += 1;
      proxy.consecutiveFailures = 0;
      proxy.cooldownLevel = 0;
      return;
    }
    if (outcome === 'exit-mismatch') {
      proxy.counts.exitMismatches += 1;
      // a proxy exiting in the wrong place won't fix itself after a few more tries
      this.#rest(proxy, outcome);
      return;
    }
    if (outcome === 'proxy-error') proxy.counts.proxyErrors += 1;
    else if (outcome === 'blocked') proxy.counts.blocked += 1;
    else throw new TypeError(`Unknown proxy outcome: ${outcome}`);

    // sessions that started before the proxy went to rest can still report: don't rest it twice
    if (proxy.state === 'resting') return;
    proxy.consecutiveFailures += 1;
    if (proxy.consecutiveFailures >= this.#failureThreshold) this.#rest(proxy, outcome);
  }

  [kRelease](proxy: PoolProxy): void {
    proxy.activeSessions = Math.max(0, proxy.activeSessions - 1);
    this.#servePending();
  }

  #rest(proxy: PoolProxy, reason: IProxyOutcome): void {
    if (proxy.state === 'resting') return;
    const fullMs = Math.min(this.#maxCooldownMs, this.#cooldownMs * 2 ** proxy.cooldownLevel);
    const restMs = Math.round(fullMs * (1 - this.#cooldownJitter * Math.random()));
    proxy.cooldownLevel += 1;
    proxy.counts.timesRested += 1;
    proxy.state = 'resting';
    proxy.restingUntil = Date.now() + restMs;
    proxy.needsExitCheck = true;
    for (const [key, sticky] of this.#stickyProxies) {
      if (sticky === proxy) this.#stickyProxies.delete(key);
    }
    proxy.restTimer = setTimeout(() => this.#restore(proxy), restMs);
    if (!this.#pending.length) proxy.restTimer.unref?.();
    this.emit('retired', {
      proxy: proxy.name,
      reason,
      restMs,
      restingUntil: new Date(proxy.restingUntil),
    });
    // Removing sticky bindings can make another proxy eligible immediately.
    this.#servePending();
  }

  #restore(proxy: PoolProxy): void {
    proxy.state = 'available';
    proxy.restingUntil = undefined;
    proxy.restTimer = undefined;
    // on probation: one more failure sends it back to rest, for twice as long
    proxy.consecutiveFailures = this.#failureThreshold - 1;
    this.emit('restored', { proxy: proxy.name });
    this.#servePending();
  }

  #tryAcquire(options: IProxyAcquireOptions): IProxyLease | null {
    const proxy = this.#pick(options);
    if (!proxy) return null;

    const sessionKey =
      options.stickyKey !== undefined
        ? createHash('sha256').update(options.stickyKey).digest('hex').slice(0, 16)
        : randomBytes(8).toString('hex');
    // Reserve capacity across a user-supplied URL callback, including reentry.
    // Only a successful callback counts as a lease or changes sticky routing.
    proxy.activeSessions += 1;
    let url: string;
    try {
      url = proxy.buildUrl({ sessionKey, stickyKey: options.stickyKey, tags: proxy.tags });
    } catch (error) {
      proxy.activeSessions -= 1;
      throw error;
    }
    proxy.counts.leases += 1;
    proxy.lastAcquiredAt = Date.now();
    proxy.acquisitionOrder = ++this.#acquisitionOrder;
    if (options.stickyKey !== undefined) this.#stickyProxies.set(options.stickyKey, proxy);
    return new ProxyLease(this, proxy, url, this.#exitCheckFor(proxy));
  }

  #pick(options: IProxyAcquireOptions): PoolProxy | null {
    if (options.stickyKey !== undefined) {
      const sticky = this.#stickyProxies.get(options.stickyKey);
      if (sticky && sticky.state === 'available' && matchesTags(sticky, options.tags)) {
        // keep the key on its proxy, even if that means waiting for a slot
        return sticky.hasFreeSlot ? sticky : null;
      }
    }

    const candidates = this.#proxies.filter(
      x => x.state === 'available' && x.hasFreeSlot && matchesTags(x, options.tags),
    );
    if (!candidates.length) return null;

    const strategy = this.#strategy;
    if (typeof strategy === 'function') {
      const picked = strategy(candidates, options);
      if (!candidates.includes(picked as PoolProxy)) {
        throw new Error('The proxy strategy must return one of the candidates it was given.');
      }
      return picked as PoolProxy;
    }
    if (strategy === 'random') {
      const total = candidates.reduce((sum, x) => sum + Math.max(0, x.weight), 0);
      if (total <= 0) return candidates[Math.floor(Math.random() * candidates.length)];
      let point = Math.random() * total;
      for (const candidate of candidates) {
        point -= Math.max(0, candidate.weight);
        if (point < 0) return candidate;
      }
      return candidates[candidates.length - 1];
    }
    if (strategy === 'least-recently-used') {
      return candidates.reduce((best, x) =>
        x.acquisitionOrder < best.acquisitionOrder ? x : best,
      );
    }
    if (strategy !== 'round-robin') throw new Error(`Unknown proxy strategy: ${strategy}`);

    // the next candidate at or after the cursor, in the order the proxies were given
    const count = this.#proxies.length;
    for (let i = 0; i < count; i += 1) {
      const proxy = this.#proxies[(this.#roundRobinIndex + i) % count];
      if (candidates.includes(proxy)) {
        this.#roundRobinIndex = (this.#proxies.indexOf(proxy) + 1) % count;
        return proxy;
      }
    }
    return null;
  }

  #exitCheckFor(proxy: PoolProxy): IUpstreamProxyExitCheck | undefined {
    if (!this.#verifyExit) return;
    if (this.#verifyExit === 'first-use' && !proxy.needsExitCheck) return;
    const check: IUpstreamProxyExitCheck = {};
    if (proxy.tags.country) check.countryCode = proxy.tags.country;
    if (proxy.tags.kind && exitCheckedKinds.has(proxy.tags.kind.toLowerCase())) {
      check.rejectHostingNetwork = true;
    }
    if (!check.countryCode && !check.rejectHostingNetwork) {
      // nothing to check this proxy against
      proxy.needsExitCheck = false;
      return;
    }
    return check;
  }

  #servePending(): void {
    for (const pending of [...this.#pending]) {
      let lease: IProxyLease | null;
      try {
        lease = this.#tryAcquire(pending.options);
      } catch (error) {
        this.#removePending(pending);
        pending.reject(error as Error);
        continue;
      }
      if (!lease) continue;
      this.#removePending(pending);
      pending.resolve(lease);
    }
  }

  #removePending(pending: IPendingAcquire): void {
    const index = this.#pending.indexOf(pending);
    if (index >= 0) this.#pending.splice(index, 1);
    if (!this.#pending.length) for (const proxy of this.#proxies) proxy.restTimer?.unref?.();
    clearTimeout(pending.timer);
    if (pending.onAbort) pending.options.signal?.removeEventListener('abort', pending.onAbort);
  }

  #exhaustedError(options: IProxyAcquireOptions): ProxyPoolError {
    const resting = this.#proxies.filter(
      x => x.state === 'resting' && matchesTags(x, options.tags),
    );
    const detail = resting.length
      ? `${resting.length} resting, the rest at their session limit`
      : 'all at their session limit';
    return new ProxyPoolError(`No proxy is free (${detail}).`, 'ERR_PROXY_POOL_EXHAUSTED');
  }
}

function matchesTags(proxy: PoolProxy, tags: IProxyTags | undefined): boolean {
  if (!tags) return true;
  for (const [key, value] of Object.entries(tags)) {
    if (value === undefined) continue;
    if (String(proxy.tags[key] ?? '').toLowerCase() !== String(value).toLowerCase()) return false;
  }
  return true;
}

/**
 * Names a proxy url without its credentials: scheme, username, host and port. The password never
 * appears.
 */
export function redactProxyUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const user = parsed.username ? `${safeDecode(parsed.username)}@` : '';
    const port = parsed.port ? `:${parsed.port}` : '';
    return `${parsed.protocol}//${user}${parsed.hostname}${port}`;
  } catch {
    // not a parseable url: drop everything before an @, which is where credentials would be
    const at = url.lastIndexOf('@');
    return at >= 0 ? `[redacted]@${url.slice(at + 1)}` : url;
  }
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
