"use strict";
var __classPrivateFieldGet = (this && this.__classPrivateFieldGet) || function (receiver, state, kind, f) {
    if (kind === "a" && !f) throw new TypeError("Private accessor was defined without a getter");
    if (typeof state === "function" ? receiver !== state || !f : !state.has(receiver)) throw new TypeError("Cannot read private member from an object whose class did not declare it");
    return kind === "m" ? f : kind === "a" ? f.call(receiver) : f ? f.value : state.get(receiver);
};
var __classPrivateFieldSet = (this && this.__classPrivateFieldSet) || function (receiver, state, value, kind, f) {
    if (kind === "m") throw new TypeError("Private method is not writable");
    if (kind === "a" && !f) throw new TypeError("Private accessor was defined without a setter");
    if (typeof state === "function" ? receiver !== state || !f : !state.has(receiver)) throw new TypeError("Cannot write private member to an object whose class did not declare it");
    return (kind === "a" ? f.call(receiver, value) : f ? f.value = value : state.set(receiver, value)), value;
};
var _ProxyLease_url, _ProxyLease_restsAtAcquisition, _ProxyLease_isReleased, _ProxyPool_instances, _ProxyPool_proxies, _ProxyPool_strategy, _ProxyPool_failureThreshold, _ProxyPool_cooldownMs, _ProxyPool_maxCooldownMs, _ProxyPool_cooldownJitter, _ProxyPool_whenExhausted, _ProxyPool_acquireTimeoutMs, _ProxyPool_verifyExit, _ProxyPool_stickyProxies, _ProxyPool_pending, _ProxyPool_roundRobinIndex, _ProxyPool_acquisitionOrder, _ProxyPool_isClosed, _ProxyPool_rest, _ProxyPool_restore, _ProxyPool_tryAcquire, _ProxyPool_pick, _ProxyPool_exitCheckFor, _ProxyPool_servePending, _ProxyPool_removePending, _ProxyPool_exhaustedError;
Object.defineProperty(exports, "__esModule", { value: true });
exports.ProxyPoolError = void 0;
exports.redactProxyUrl = redactProxyUrl;
const crypto_1 = require("crypto");
const events_1 = require("events");
const util_1 = require("util");
class ProxyPoolError extends Error {
    constructor(message, code) {
        super(message);
        this.code = code;
        this.name = 'ProxyPoolError';
    }
}
exports.ProxyPoolError = ProxyPoolError;
const exitCheckedKinds = new Set(['residential', 'mobile', 'isp']);
class PoolProxy {
    constructor(entry, name, maxSessions) {
        this.entry = entry;
        this.activeSessions = 0;
        this.acquisitionOrder = 0;
        this.state = 'available';
        this.cooldownLevel = 0;
        this.consecutiveFailures = 0;
        this.needsExitCheck = true;
        this.counts = {
            leases: 0,
            successes: 0,
            proxyErrors: 0,
            blocked: 0,
            exitMismatches: 0,
            timesRested: 0,
        };
        this.name = name;
        this.tags = Object.freeze({ ...entry.tags });
        this.weight = entry.weight ?? 1;
        this.maxSessions = entry.maxSessions ?? maxSessions;
    }
    get hasFreeSlot() {
        return this.activeSessions < this.maxSessions;
    }
    buildUrl(context) {
        const { url } = this.entry;
        if (typeof url === 'function')
            return url(context);
        return url.replace(/\{session\}/g, context.sessionKey);
    }
}
class ProxyLease {
    get url() {
        return __classPrivateFieldGet(this, _ProxyLease_url, "f");
    }
    get name() {
        return this.proxy.name;
    }
    get tags() {
        return this.proxy.tags;
    }
    constructor(pool, proxy, url, exitCheck) {
        this.pool = pool;
        this.proxy = proxy;
        _ProxyLease_url.set(this, void 0);
        _ProxyLease_restsAtAcquisition.set(this, void 0);
        _ProxyLease_isReleased.set(this, false);
        __classPrivateFieldSet(this, _ProxyLease_url, url, "f");
        __classPrivateFieldSet(this, _ProxyLease_restsAtAcquisition, proxy.counts.timesRested, "f");
        if (exitCheck)
            this.exitCheck = exitCheck;
    }
    report(outcome) {
        this.pool[kReport](this.proxy, outcome);
    }
    release() {
        if (__classPrivateFieldGet(this, _ProxyLease_isReleased, "f"))
            return;
        __classPrivateFieldSet(this, _ProxyLease_isReleased, true, "f");
        this.pool[kRelease](this.proxy);
    }
    exitVerified() {
        if (this.exitCheck && this.proxy.counts.timesRested === __classPrivateFieldGet(this, _ProxyLease_restsAtAcquisition, "f")) {
            this.proxy.needsExitCheck = false;
        }
    }
    toJSON() {
        return { name: this.name, tags: this.tags };
    }
    [(_ProxyLease_url = new WeakMap(), _ProxyLease_restsAtAcquisition = new WeakMap(), _ProxyLease_isReleased = new WeakMap(), util_1.inspect.custom)]() {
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
class ProxyPool extends events_1.EventEmitter {
    constructor(options) {
        super();
        _ProxyPool_instances.add(this);
        _ProxyPool_proxies.set(this, void 0);
        _ProxyPool_strategy.set(this, void 0);
        _ProxyPool_failureThreshold.set(this, void 0);
        _ProxyPool_cooldownMs.set(this, void 0);
        _ProxyPool_maxCooldownMs.set(this, void 0);
        _ProxyPool_cooldownJitter.set(this, void 0);
        _ProxyPool_whenExhausted.set(this, void 0);
        _ProxyPool_acquireTimeoutMs.set(this, void 0);
        _ProxyPool_verifyExit.set(this, void 0);
        _ProxyPool_stickyProxies.set(this, new Map());
        _ProxyPool_pending.set(this, []);
        _ProxyPool_roundRobinIndex.set(this, 0);
        _ProxyPool_acquisitionOrder.set(this, 0);
        _ProxyPool_isClosed.set(this, false);
        if (!options?.proxies?.length)
            throw new Error('ProxyPool needs at least one proxy.');
        const maxSessions = options.maxSessionsPerProxy ?? Infinity;
        if (!(maxSessions >= 1))
            throw new Error('maxSessionsPerProxy must be 1 or more.');
        __classPrivateFieldSet(this, _ProxyPool_strategy, options.strategy ?? 'round-robin', "f");
        __classPrivateFieldSet(this, _ProxyPool_failureThreshold, Math.max(1, options.failureThreshold ?? 3), "f");
        __classPrivateFieldSet(this, _ProxyPool_cooldownMs, options.cooldownMs ?? 60e3, "f");
        __classPrivateFieldSet(this, _ProxyPool_maxCooldownMs, Math.max(__classPrivateFieldGet(this, _ProxyPool_cooldownMs, "f"), options.maxCooldownMs ?? 30 * 60e3), "f");
        __classPrivateFieldSet(this, _ProxyPool_cooldownJitter, Math.min(1, Math.max(0, options.cooldownJitter ?? 0.25)), "f");
        __classPrivateFieldSet(this, _ProxyPool_whenExhausted, options.whenExhausted ?? 'wait', "f");
        __classPrivateFieldSet(this, _ProxyPool_acquireTimeoutMs, options.acquireTimeoutMs ?? 60e3, "f");
        const verifyExit = options.verifyExit === true ? 'first-use' : options.verifyExit;
        __classPrivateFieldSet(this, _ProxyPool_verifyExit, verifyExit || false, "f");
        const names = new Set();
        __classPrivateFieldSet(this, _ProxyPool_proxies, options.proxies.map((proxy, index) => {
            const entry = typeof proxy === 'string' ? { url: proxy } : proxy;
            if (!entry?.url)
                throw new Error(`Proxy ${index + 1} has no url.`);
            let name = entry.name ??
                (typeof entry.url === 'string' ? redactProxyUrl(entry.url) : `proxy-${index + 1}`);
            if (names.has(name))
                name = `${name}#${index + 1}`;
            names.add(name);
            return new PoolProxy(entry, name, maxSessions);
        }), "f");
    }
    /**
     * Leases a proxy for one session. Waits for a free one when all are resting or full, unless the pool
     * was created with `whenExhausted: 'throw'`.
     */
    acquire(options = {}) {
        if (__classPrivateFieldGet(this, _ProxyPool_isClosed, "f")) {
            return Promise.reject(new ProxyPoolError('The proxy pool is closed.', 'ERR_PROXY_POOL_CLOSED'));
        }
        if (options.signal?.aborted) {
            return Promise.reject(options.signal.reason ?? new Error('The operation was aborted'));
        }
        const matching = __classPrivateFieldGet(this, _ProxyPool_proxies, "f").filter(x => matchesTags(x, options.tags));
        if (!matching.length) {
            return Promise.reject(new ProxyPoolError(`No proxy in the pool has the tags ${JSON.stringify(options.tags)}.`, 'ERR_PROXY_POOL_NO_MATCH'));
        }
        let lease;
        try {
            lease = __classPrivateFieldGet(this, _ProxyPool_instances, "m", _ProxyPool_tryAcquire).call(this, options);
        }
        catch (error) {
            return Promise.reject(error);
        }
        if (lease)
            return Promise.resolve(lease);
        if (__classPrivateFieldGet(this, _ProxyPool_whenExhausted, "f") === 'throw') {
            return Promise.reject(__classPrivateFieldGet(this, _ProxyPool_instances, "m", _ProxyPool_exhaustedError).call(this, options));
        }
        return new Promise((resolve, reject) => {
            const pending = { options, resolve, reject };
            const fail = (error) => {
                __classPrivateFieldGet(this, _ProxyPool_instances, "m", _ProxyPool_removePending).call(this, pending);
                reject(error);
            };
            if (__classPrivateFieldGet(this, _ProxyPool_acquireTimeoutMs, "f") > 0) {
                pending.timer = setTimeout(() => fail(__classPrivateFieldGet(this, _ProxyPool_instances, "m", _ProxyPool_exhaustedError).call(this, options)), __classPrivateFieldGet(this, _ProxyPool_acquireTimeoutMs, "f"));
            }
            const signal = options.signal;
            if (signal) {
                pending.onAbort = () => fail(signal.reason ?? new Error('The operation was aborted'));
                signal.addEventListener('abort', pending.onAbort, { once: true });
            }
            __classPrivateFieldGet(this, _ProxyPool_pending, "f").push(pending);
            if (__classPrivateFieldGet(this, _ProxyPool_pending, "f").length === 1)
                for (const proxy of __classPrivateFieldGet(this, _ProxyPool_proxies, "f"))
                    proxy.restTimer?.ref?.();
        });
    }
    /** Each proxy's state and counts. Names only: no credentials. */
    stats() {
        return __classPrivateFieldGet(this, _ProxyPool_proxies, "f").map(proxy => ({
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
    close() {
        __classPrivateFieldSet(this, _ProxyPool_isClosed, true, "f");
        for (const proxy of __classPrivateFieldGet(this, _ProxyPool_proxies, "f"))
            clearTimeout(proxy.restTimer);
        for (const pending of [...__classPrivateFieldGet(this, _ProxyPool_pending, "f")]) {
            __classPrivateFieldGet(this, _ProxyPool_instances, "m", _ProxyPool_removePending).call(this, pending);
            pending.reject(new ProxyPoolError('The proxy pool is closed.', 'ERR_PROXY_POOL_CLOSED'));
        }
    }
    on(event, listener) {
        return super.on(event, listener);
    }
    once(event, listener) {
        return super.once(event, listener);
    }
    off(event, listener) {
        return super.off(event, listener);
    }
    emit(event, data) {
        return super.emit(event, data);
    }
    [(_ProxyPool_proxies = new WeakMap(), _ProxyPool_strategy = new WeakMap(), _ProxyPool_failureThreshold = new WeakMap(), _ProxyPool_cooldownMs = new WeakMap(), _ProxyPool_maxCooldownMs = new WeakMap(), _ProxyPool_cooldownJitter = new WeakMap(), _ProxyPool_whenExhausted = new WeakMap(), _ProxyPool_acquireTimeoutMs = new WeakMap(), _ProxyPool_verifyExit = new WeakMap(), _ProxyPool_stickyProxies = new WeakMap(), _ProxyPool_pending = new WeakMap(), _ProxyPool_roundRobinIndex = new WeakMap(), _ProxyPool_acquisitionOrder = new WeakMap(), _ProxyPool_isClosed = new WeakMap(), _ProxyPool_instances = new WeakSet(), util_1.inspect.custom)]() {
        return `ProxyPool { proxies: ${__classPrivateFieldGet(this, _ProxyPool_proxies, "f").length} }`;
    }
    [kReport](proxy, outcome) {
        if (outcome === 'ok') {
            proxy.counts.successes += 1;
            proxy.consecutiveFailures = 0;
            proxy.cooldownLevel = 0;
            return;
        }
        if (outcome === 'exit-mismatch') {
            proxy.counts.exitMismatches += 1;
            // a proxy exiting in the wrong place won't fix itself after a few more tries
            __classPrivateFieldGet(this, _ProxyPool_instances, "m", _ProxyPool_rest).call(this, proxy, outcome);
            return;
        }
        if (outcome === 'proxy-error')
            proxy.counts.proxyErrors += 1;
        else if (outcome === 'blocked')
            proxy.counts.blocked += 1;
        else
            throw new TypeError(`Unknown proxy outcome: ${outcome}`);
        // sessions that started before the proxy went to rest can still report: don't rest it twice
        if (proxy.state === 'resting')
            return;
        proxy.consecutiveFailures += 1;
        if (proxy.consecutiveFailures >= __classPrivateFieldGet(this, _ProxyPool_failureThreshold, "f"))
            __classPrivateFieldGet(this, _ProxyPool_instances, "m", _ProxyPool_rest).call(this, proxy, outcome);
    }
    [kRelease](proxy) {
        proxy.activeSessions = Math.max(0, proxy.activeSessions - 1);
        __classPrivateFieldGet(this, _ProxyPool_instances, "m", _ProxyPool_servePending).call(this);
    }
}
_ProxyPool_rest = function _ProxyPool_rest(proxy, reason) {
    if (proxy.state === 'resting')
        return;
    const fullMs = Math.min(__classPrivateFieldGet(this, _ProxyPool_maxCooldownMs, "f"), __classPrivateFieldGet(this, _ProxyPool_cooldownMs, "f") * 2 ** proxy.cooldownLevel);
    const restMs = Math.round(fullMs * (1 - __classPrivateFieldGet(this, _ProxyPool_cooldownJitter, "f") * Math.random()));
    proxy.cooldownLevel += 1;
    proxy.counts.timesRested += 1;
    proxy.state = 'resting';
    proxy.restingUntil = Date.now() + restMs;
    proxy.needsExitCheck = true;
    for (const [key, sticky] of __classPrivateFieldGet(this, _ProxyPool_stickyProxies, "f")) {
        if (sticky === proxy)
            __classPrivateFieldGet(this, _ProxyPool_stickyProxies, "f").delete(key);
    }
    proxy.restTimer = setTimeout(() => __classPrivateFieldGet(this, _ProxyPool_instances, "m", _ProxyPool_restore).call(this, proxy), restMs);
    if (!__classPrivateFieldGet(this, _ProxyPool_pending, "f").length)
        proxy.restTimer.unref?.();
    this.emit('retired', {
        proxy: proxy.name,
        reason,
        restMs,
        restingUntil: new Date(proxy.restingUntil),
    });
    // Removing sticky bindings can make another proxy eligible immediately.
    __classPrivateFieldGet(this, _ProxyPool_instances, "m", _ProxyPool_servePending).call(this);
}, _ProxyPool_restore = function _ProxyPool_restore(proxy) {
    proxy.state = 'available';
    proxy.restingUntil = undefined;
    proxy.restTimer = undefined;
    // on probation: one more failure sends it back to rest, for twice as long
    proxy.consecutiveFailures = __classPrivateFieldGet(this, _ProxyPool_failureThreshold, "f") - 1;
    this.emit('restored', { proxy: proxy.name });
    __classPrivateFieldGet(this, _ProxyPool_instances, "m", _ProxyPool_servePending).call(this);
}, _ProxyPool_tryAcquire = function _ProxyPool_tryAcquire(options) {
    var _a;
    const proxy = __classPrivateFieldGet(this, _ProxyPool_instances, "m", _ProxyPool_pick).call(this, options);
    if (!proxy)
        return null;
    const sessionKey = options.stickyKey !== undefined
        ? (0, crypto_1.createHash)('sha256').update(options.stickyKey).digest('hex').slice(0, 16)
        : (0, crypto_1.randomBytes)(8).toString('hex');
    // Reserve capacity across a user-supplied URL callback, including reentry.
    // Only a successful callback counts as a lease or changes sticky routing.
    proxy.activeSessions += 1;
    let url;
    try {
        url = proxy.buildUrl({ sessionKey, stickyKey: options.stickyKey, tags: proxy.tags });
    }
    catch (error) {
        proxy.activeSessions -= 1;
        throw error;
    }
    proxy.counts.leases += 1;
    proxy.lastAcquiredAt = Date.now();
    proxy.acquisitionOrder = __classPrivateFieldSet(this, _ProxyPool_acquisitionOrder, (_a = __classPrivateFieldGet(this, _ProxyPool_acquisitionOrder, "f"), ++_a), "f");
    if (options.stickyKey !== undefined)
        __classPrivateFieldGet(this, _ProxyPool_stickyProxies, "f").set(options.stickyKey, proxy);
    return new ProxyLease(this, proxy, url, __classPrivateFieldGet(this, _ProxyPool_instances, "m", _ProxyPool_exitCheckFor).call(this, proxy));
}, _ProxyPool_pick = function _ProxyPool_pick(options) {
    if (options.stickyKey !== undefined) {
        const sticky = __classPrivateFieldGet(this, _ProxyPool_stickyProxies, "f").get(options.stickyKey);
        if (sticky && sticky.state === 'available' && matchesTags(sticky, options.tags)) {
            // keep the key on its proxy, even if that means waiting for a slot
            return sticky.hasFreeSlot ? sticky : null;
        }
    }
    const candidates = __classPrivateFieldGet(this, _ProxyPool_proxies, "f").filter(x => x.state === 'available' && x.hasFreeSlot && matchesTags(x, options.tags));
    if (!candidates.length)
        return null;
    const strategy = __classPrivateFieldGet(this, _ProxyPool_strategy, "f");
    if (typeof strategy === 'function') {
        const picked = strategy(candidates, options);
        if (!candidates.includes(picked)) {
            throw new Error('The proxy strategy must return one of the candidates it was given.');
        }
        return picked;
    }
    if (strategy === 'random') {
        const total = candidates.reduce((sum, x) => sum + Math.max(0, x.weight), 0);
        if (total <= 0)
            return candidates[Math.floor(Math.random() * candidates.length)];
        let point = Math.random() * total;
        for (const candidate of candidates) {
            point -= Math.max(0, candidate.weight);
            if (point < 0)
                return candidate;
        }
        return candidates[candidates.length - 1];
    }
    if (strategy === 'least-recently-used') {
        return candidates.reduce((best, x) => x.acquisitionOrder < best.acquisitionOrder ? x : best);
    }
    if (strategy !== 'round-robin')
        throw new Error(`Unknown proxy strategy: ${strategy}`);
    // the next candidate at or after the cursor, in the order the proxies were given
    const count = __classPrivateFieldGet(this, _ProxyPool_proxies, "f").length;
    for (let i = 0; i < count; i += 1) {
        const proxy = __classPrivateFieldGet(this, _ProxyPool_proxies, "f")[(__classPrivateFieldGet(this, _ProxyPool_roundRobinIndex, "f") + i) % count];
        if (candidates.includes(proxy)) {
            __classPrivateFieldSet(this, _ProxyPool_roundRobinIndex, (__classPrivateFieldGet(this, _ProxyPool_proxies, "f").indexOf(proxy) + 1) % count, "f");
            return proxy;
        }
    }
    return null;
}, _ProxyPool_exitCheckFor = function _ProxyPool_exitCheckFor(proxy) {
    if (!__classPrivateFieldGet(this, _ProxyPool_verifyExit, "f"))
        return;
    if (__classPrivateFieldGet(this, _ProxyPool_verifyExit, "f") === 'first-use' && !proxy.needsExitCheck)
        return;
    const check = {};
    if (proxy.tags.country)
        check.countryCode = proxy.tags.country;
    if (proxy.tags.kind && exitCheckedKinds.has(proxy.tags.kind.toLowerCase())) {
        check.rejectHostingNetwork = true;
    }
    if (!check.countryCode && !check.rejectHostingNetwork) {
        // nothing to check this proxy against
        proxy.needsExitCheck = false;
        return;
    }
    return check;
}, _ProxyPool_servePending = function _ProxyPool_servePending() {
    for (const pending of [...__classPrivateFieldGet(this, _ProxyPool_pending, "f")]) {
        let lease;
        try {
            lease = __classPrivateFieldGet(this, _ProxyPool_instances, "m", _ProxyPool_tryAcquire).call(this, pending.options);
        }
        catch (error) {
            __classPrivateFieldGet(this, _ProxyPool_instances, "m", _ProxyPool_removePending).call(this, pending);
            pending.reject(error);
            continue;
        }
        if (!lease)
            continue;
        __classPrivateFieldGet(this, _ProxyPool_instances, "m", _ProxyPool_removePending).call(this, pending);
        pending.resolve(lease);
    }
}, _ProxyPool_removePending = function _ProxyPool_removePending(pending) {
    const index = __classPrivateFieldGet(this, _ProxyPool_pending, "f").indexOf(pending);
    if (index >= 0)
        __classPrivateFieldGet(this, _ProxyPool_pending, "f").splice(index, 1);
    if (!__classPrivateFieldGet(this, _ProxyPool_pending, "f").length)
        for (const proxy of __classPrivateFieldGet(this, _ProxyPool_proxies, "f"))
            proxy.restTimer?.unref?.();
    clearTimeout(pending.timer);
    if (pending.onAbort)
        pending.options.signal?.removeEventListener('abort', pending.onAbort);
}, _ProxyPool_exhaustedError = function _ProxyPool_exhaustedError(options) {
    const resting = __classPrivateFieldGet(this, _ProxyPool_proxies, "f").filter(x => x.state === 'resting' && matchesTags(x, options.tags));
    const detail = resting.length
        ? `${resting.length} resting, the rest at their session limit`
        : 'all at their session limit';
    return new ProxyPoolError(`No proxy is free (${detail}).`, 'ERR_PROXY_POOL_EXHAUSTED');
};
exports.default = ProxyPool;
function matchesTags(proxy, tags) {
    if (!tags)
        return true;
    for (const [key, value] of Object.entries(tags)) {
        if (value === undefined)
            continue;
        if (String(proxy.tags[key] ?? '').toLowerCase() !== String(value).toLowerCase())
            return false;
    }
    return true;
}
/**
 * Names a proxy url without its credentials: scheme, username, host and port. The password never
 * appears.
 */
function redactProxyUrl(url) {
    try {
        const parsed = new URL(url);
        const user = parsed.username ? `${safeDecode(parsed.username)}@` : '';
        const port = parsed.port ? `:${parsed.port}` : '';
        return `${parsed.protocol}//${user}${parsed.hostname}${port}`;
    }
    catch {
        // not a parseable url: drop everything before an @, which is where credentials would be
        const at = url.lastIndexOf('@');
        return at >= 0 ? `[redacted]@${url.slice(at + 1)}` : url;
    }
}
function safeDecode(value) {
    try {
        return decodeURIComponent(value);
    }
    catch {
        return value;
    }
}
//# sourceMappingURL=ProxyPool.js.map