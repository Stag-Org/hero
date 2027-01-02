import { IAssignmentType } from '@double-agent/collect-controller/interfaces/IAssignment';
import { randomBytes } from 'crypto';
import * as http from 'http';
import * as http2 from 'http2';
import Config from '@double-agent/config';
import Session from './Session';
import PluginDelegate from './PluginDelegate';
import BaseServer from '../servers/BaseServer';

export default class SessionTracker {
  private pluginDelegate: PluginDelegate = new PluginDelegate();
  // Maps, so only the ids of real sessions match
  private sessions = new Map<string, Session>();
  private sessionExpiryById = new Map<string, NodeJS.Timeout>();

  public async createSession(
    assignmentType: IAssignmentType,
    userAgentId: string,
  ): Promise<Session> {
    // random, so a session's id can't be worked out from another's
    const sessionId = randomBytes(16).toString('hex');
    console.log('CREATED SESSION ', sessionId, userAgentId);
    const session = new Session(sessionId, userAgentId, assignmentType, this, this.pluginDelegate);
    try {
      await session.startServers();
    } catch (error) {
      await session.close();
      throw error;
    }

    this.sessions.set(sessionId, session);
    this.scheduleSessionExpiry(sessionId);
    return session;
  }

  public getSession(sessionId: string): Session | undefined {
    return this.sessions.get(sessionId);
  }

  public touchSession(sessionId: string): void {
    if (this.sessions.has(sessionId)) this.scheduleSessionExpiry(sessionId);
  }

  public getSessionIdFromServerRequest(
    server: BaseServer,
    req: http.IncomingMessage | http2.Http2ServerRequest,
  ): string {
    const requestUrl = server.getRequestUrl(req);
    const sessionId = requestUrl.searchParams.get('sessionId');
    if (!sessionId) throw new Error(`Missing session: ${requestUrl}`);
    return sessionId;
  }

  public getSessionFromServerRequest(
    server: BaseServer,
    req: http.IncomingMessage | http2.Http2ServerRequest,
  ): Session | undefined {
    const sessionId = this.getSessionIdFromServerRequest(server, req);
    return this.sessions.get(sessionId);
  }

  public async deleteSession(sessionId: string): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    this.clearSessionExpiry(sessionId);
    await session.close();
    this.sessions.delete(sessionId);
  }

  public async shutdown(): Promise<void> {
    await Promise.allSettled([...this.sessions.values()].map(x => x.close()));
    await Promise.allSettled(this.pluginDelegate.plugins.map(x => x.stop()));
    this.clearAllSessionExpiry();
  }

  private scheduleSessionExpiry(sessionId: string): void {
    const ttlMs = Config.collect.sessionTtlMs;
    if (!ttlMs || ttlMs <= 0) return;
    this.clearSessionExpiry(sessionId);
    const timeout = setTimeout(() => {
      console.warn('Session expired due to inactivity/ttl', sessionId);
      const session = this.sessions.get(sessionId);
      this.deleteSession(sessionId)
        .then(() => session?.onExpired?.())
        .catch(error => console.log('Error closing expired session %s', sessionId, error));
    }, ttlMs);
    timeout.unref();
    this.sessionExpiryById.set(sessionId, timeout);
  }

  private clearSessionExpiry(sessionId: string): void {
    const timeout = this.sessionExpiryById.get(sessionId);
    if (timeout) {
      clearTimeout(timeout);
      this.sessionExpiryById.delete(sessionId);
    }
  }

  private clearAllSessionExpiry(): void {
    for (const sessionId of [...this.sessionExpiryById.keys()]) {
      this.clearSessionExpiry(sessionId);
    }
  }
}
