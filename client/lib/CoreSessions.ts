import Queue from '@stag-org/commons/lib/Queue';
import { ITabSessionMeta } from '@stag-org/hero-interfaces/ISessionMeta';
import ISessionCreateOptions from '@stag-org/hero-interfaces/ISessionCreateOptions';
import Resolvable from '@stag-org/commons/lib/Resolvable';
import ConnectionToHeroCore from '../connections/ConnectionToHeroCore';
import CoreSession from './CoreSession';
import CallsiteLocator from './CallsiteLocator';

export default class CoreSessions {
  public set concurrency(value: number) {
    this.queue.concurrency = value;
  }

  private readonly sessionsById = new Map<string, CoreSession>();
  private readonly queue: Queue;
  private readonly sessionTimeoutMillis?: number;

  constructor(
    readonly connection: ConnectionToHeroCore,
    concurrency?: number,
    sessionTimeoutMillis?: number,
  ) {
    this.queue = new Queue('AGENT QUEUE');
    this.queue.concurrency = concurrency ?? 10;
    this.sessionTimeoutMillis = sessionTimeoutMillis;
  }

  public create(
    options: ISessionCreateOptions,
    callsiteLocator: CallsiteLocator,
    signal?: AbortSignal,
  ): Promise<CoreSession> {
    const sessionResolvable = new Resolvable<CoreSession>();
    const cancel = (error: Error): void => {
      signal?.removeEventListener('abort', onAbort);
      if (sessionResolvable.resolved) sessionResolvable.resolved.terminate(error, true);
      else sessionResolvable.reject(error);
    };
    const onAbort = (): void => cancel(signal?.reason);
    if (signal?.aborted) return Promise.reject(signal.reason);
    signal?.addEventListener('abort', onAbort, { once: true });
    void this.queue
      .run<void>(
        async () => {
          if (sessionResolvable.isResolved) return;
          const sessionMeta = await this.connection.commandQueue.run<
            ITabSessionMeta & { sessionToken: string }
          >('Core.createSession', options);
          const coreSession = new CoreSession(
            sessionMeta,
            this.connection,
            options,
            callsiteLocator,
          );
          if (sessionResolvable.isResolved) {
            // the caller gave up while Core created the session: nobody owns it, so close it
            await coreSession.close(true).catch(() => null);
            return;
          }
          const id = coreSession.sessionId;
          this.sessionsById.set(id, coreSession);
          coreSession.once('close', () => {
            signal?.removeEventListener('abort', onAbort);
            this.sessionsById.delete(id);
          });

          sessionResolvable.resolve(coreSession);
          // wait for close before "releasing" this slot
          await new Promise(resolve => coreSession.once('close', resolve));
        },
        { timeoutMillis: this.sessionTimeoutMillis },
      )
      .catch(cancel);
    return sessionResolvable.promise;
  }

  public get size(): number {
    return this.sessionsById.size;
  }

  public hasAvailability(): boolean {
    return this.queue.canRunMoreConcurrently();
  }

  public get(sessionId: string): CoreSession | undefined {
    return this.sessionsById.get(sessionId);
  }

  public willStop(): void {
    this.queue.willStop();
  }

  public stop(closeError: Error): boolean {
    const hasSessions = this.sessionsById.size > 0;
    this.queue.stop(closeError);
    for (const session of this.sessionsById.values()) {
      session.terminate(closeError, false);
    }
    return hasSessions;
  }
}
