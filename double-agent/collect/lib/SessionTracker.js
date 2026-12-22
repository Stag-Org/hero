"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const crypto_1 = require("crypto");
const config_1 = require("@double-agent/config");
const Session_1 = require("./Session");
const PluginDelegate_1 = require("./PluginDelegate");
class SessionTracker {
    constructor() {
        this.pluginDelegate = new PluginDelegate_1.default();
        // Maps, so only the ids of real sessions match
        this.sessions = new Map();
        this.sessionExpiryById = new Map();
    }
    async createSession(assignmentType, userAgentId) {
        // random, so a session's id can't be worked out from another's
        const sessionId = (0, crypto_1.randomBytes)(16).toString('hex');
        console.log('CREATED SESSION ', sessionId, userAgentId);
        const session = new Session_1.default(sessionId, userAgentId, assignmentType, this, this.pluginDelegate);
        await session.startServers();
        this.sessions.set(sessionId, session);
        this.scheduleSessionExpiry(sessionId);
        return session;
    }
    getSession(sessionId) {
        return this.sessions.get(sessionId);
    }
    touchSession(sessionId) {
        if (this.sessions.has(sessionId))
            this.scheduleSessionExpiry(sessionId);
    }
    getSessionIdFromServerRequest(server, req) {
        const requestUrl = server.getRequestUrl(req);
        const sessionId = requestUrl.searchParams.get('sessionId');
        if (!sessionId)
            throw new Error(`Missing session: ${requestUrl}`);
        return sessionId;
    }
    getSessionFromServerRequest(server, req) {
        const sessionId = this.getSessionIdFromServerRequest(server, req);
        return this.sessions.get(sessionId);
    }
    async deleteSession(sessionId) {
        const session = this.sessions.get(sessionId);
        if (!session)
            return;
        this.clearSessionExpiry(sessionId);
        await session.close();
        this.sessions.delete(sessionId);
    }
    async shutdown() {
        await Promise.allSettled([...this.sessions.values()].map((x) => x.close()));
        await Promise.allSettled(this.pluginDelegate.plugins.map((x) => x.stop()));
        this.clearAllSessionExpiry();
    }
    scheduleSessionExpiry(sessionId) {
        const ttlMs = config_1.default.collect.sessionTtlMs;
        if (!ttlMs || ttlMs <= 0)
            return;
        this.clearSessionExpiry(sessionId);
        const timeout = setTimeout(() => {
            console.warn('Session expired due to inactivity/ttl', sessionId);
            this.deleteSession(sessionId).catch(error => console.log('Error closing expired session %s', sessionId, error));
        }, ttlMs);
        timeout.unref();
        this.sessionExpiryById.set(sessionId, timeout);
    }
    clearSessionExpiry(sessionId) {
        const timeout = this.sessionExpiryById.get(sessionId);
        if (timeout) {
            clearTimeout(timeout);
            this.sessionExpiryById.delete(sessionId);
        }
    }
    clearAllSessionExpiry() {
        for (const sessionId of [...this.sessionExpiryById.keys()]) {
            this.clearSessionExpiry(sessionId);
        }
    }
}
exports.default = SessionTracker;
//# sourceMappingURL=SessionTracker.js.map