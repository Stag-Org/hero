import { IJsPath } from '@stag-org/js-path';
import ISessionMeta from '@stag-org/hero-interfaces/ISessionMeta';
import Resolvable from '@stag-org/commons/lib/Resolvable';
import Log from '@stag-org/commons/lib/Logger';
import ICoreCommandRequestPayload from '@stag-org/hero-interfaces/ICoreCommandRequestPayload';
import DisconnectedError from '@stag-org/net/errors/DisconnectedError';
import ConnectionToHeroCore from '../connections/ConnectionToHeroCore';
import ICommandCounter from '../interfaces/ICommandCounter';
import CallsiteLocator from './CallsiteLocator';

const { log } = Log(module);

type IListenerFn = (...args: any[]) => void;

// a listener is identified by the function object itself: two bound functions or two closures
// share their source text, so the text can't tell them apart (#208)
let listenerIdentityCounter = 0;
const listenerIdentities = new WeakMap<IListenerFn, number>();
function getListenerIdentity(listenerFn: IListenerFn): number {
  let identity = listenerIdentities.get(listenerFn);
  if (identity === undefined) {
    listenerIdentityCounter += 1;
    identity = listenerIdentityCounter;
    listenerIdentities.set(listenerFn, identity);
  }
  return identity;
}
type IInterceptorFn = (...args: any[]) => any;

export default class CoreEventHeap {
  private readonly connection: ConnectionToHeroCore;
  private readonly listenerFnById: Map<string, IListenerFn> = new Map();
  private readonly listenerIdByHandle: Map<string, string> = new Map();
  private readonly eventInterceptors: Map<string, IInterceptorFn[]> = new Map();
  private readonly meta: ISessionMeta;
  private readonly commandCounter: ICommandCounter;
  private readonly pendingByHandle = new Map<string, Promise<void>>();
  private readonly pendingDispatch = new Map<string, Promise<void>>();
  private pendingRegistrations: Promise<any> = Promise.resolve();
  private callsiteLocator: CallsiteLocator;

  constructor(
    meta: ISessionMeta,
    connection: ConnectionToHeroCore,
    commandCounter: ICommandCounter,
    callsiteLocator: CallsiteLocator,
  ) {
    this.meta = meta;
    this.connection = connection;
    this.commandCounter = commandCounter;
    this.callsiteLocator = callsiteLocator;
  }

  public hasEventInterceptors(type: string): boolean {
    return this.eventInterceptors.has(type);
  }

  public registerEventInterceptors(interceptors: { [type: string]: IInterceptorFn }): void {
    for (const [type, interceptor] of Object.entries(interceptors)) {
      const events = this.eventInterceptors.get(type) ?? [];
      events.push(interceptor);
      this.eventInterceptors.set(type, events);
    }
  }

  public async addListener(
    jsPath: IJsPath | null | undefined,
    type: string,
    listenerFn: (...args: any[]) => void,
    options?: any,
    extras?: Partial<ICoreCommandRequestPayload>,
  ): Promise<void> {
    const handle = this.generateListenerHandle(jsPath, type, listenerFn);
    if (this.listenerIdByHandle.has(handle)) return;
    const pending = this.pendingByHandle.get(handle);
    if (pending) return pending;

    extras ??= {};
    extras.callsite ??= this.callsiteLocator.getCurrent();

    const subscriptionPromise = this.connection.sendRequest({
      commandId: this.commandCounter.nextCommandId,
      meta: this.meta,
      startTime: Date.now(),
      command: 'Events.addEventListener',
      args: [jsPath, type, options],
      ...extras,
    });

    const registered = new Resolvable<void>();
    this.pendingRegistrations = this.pendingRegistrations.then(() => registered.promise);
    let registration!: Promise<void>;
    registration = (async () => {
      const response = await subscriptionPromise;
      if (!response) throw new DisconnectedError(this.connection.transport?.host);
      const { listenerId } = response;

      const wrapped = this.wrapHandler(type, listenerFn);
      this.listenerFnById.set(listenerId, wrapped);
      if (this.pendingByHandle.get(handle) !== registration) {
        this.listenerFnById.delete(listenerId);
        this.unsubscribe(listenerId, options, {});
        return;
      }
      this.listenerIdByHandle.set(handle, listenerId);
    })();
    this.pendingByHandle.set(handle, registration);
    try {
      await registration;
    } finally {
      if (this.pendingByHandle.get(handle) === registration) this.pendingByHandle.delete(handle);
      registered.resolve();
    }
  }

  public removeListener(
    jsPath: IJsPath | null | undefined,
    type: string,
    listenerFn: (...args: any[]) => void,
    options?: any,
    extras?: Partial<ICoreCommandRequestPayload>,
  ): void {
    const handle = this.generateListenerHandle(jsPath, type, listenerFn);
    this.pendingByHandle.delete(handle);
    const listenerId = this.listenerIdByHandle.get(handle);
    if (!listenerId) return;
    this.listenerFnById.delete(listenerId);
    this.listenerIdByHandle.delete(handle);
    this.unsubscribe(listenerId, options, extras ?? {});
  }

  private unsubscribe(
    listenerId: string,
    options: any,
    extras: Partial<ICoreCommandRequestPayload>,
  ): void {
    extras.callsite ??= this.callsiteLocator.getCurrent();

    this.connection
      .sendRequest({
        commandId: this.commandCounter.nextCommandId,
        meta: this.meta,
        startTime: Date.now(),
        command: 'Events.removeEventListener',
        args: [listenerId, options],
        ...extras,
      })
      .catch(error => {
        if (error instanceof DisconnectedError) return;
        log.warn('removeEventListener Error: ', { error, sessionId: this.meta.sessionId });
      });
  }

  public incomingEvent(meta: ISessionMeta, listenerId: string | undefined, eventArgs: any[]): void {
    // an event without a listener id has no listener to call
    if (!listenerId) return;
    const pending =
      this.pendingDispatch.get(listenerId) ??
      (this.listenerFnById.has(listenerId) ? Promise.resolve() : this.pendingRegistrations);
    // Order callback invocation without waiting on user promises (callbacks
    // can themselves wait for the next event).
    const report = (error: unknown): void =>
      void log.error('incomingEvent Error: ', { error, sessionId: this.meta.sessionId });
    const dispatch = pending
      .then(() => {
        const listener = this.listenerFnById.get(listenerId);
        if (listener) void Promise.resolve(listener(...eventArgs)).catch(report);
      })
      .catch(report);
    this.pendingDispatch.set(listenerId, dispatch);
    void dispatch.then(() => {
      if (this.pendingDispatch.get(listenerId) === dispatch)
        this.pendingDispatch.delete(listenerId);
    });
  }

  private generateListenerHandle(
    jsPath: IJsPath | null | undefined,
    type: string,
    listenerFn: (...args: any[]) => void,
  ): string {
    const parts = [jsPath ? JSON.stringify(jsPath) : 'BASE'];
    parts.push(type);
    parts.push(String(getListenerIdentity(listenerFn)));
    return parts.join(':');
  }

  private wrapHandler(
    type: string,
    listenerFn: (...args: any[]) => void,
  ): (...args: any[]) => void {
    const interceptorFns = this.eventInterceptors.get(type);
    if (!interceptorFns) return listenerFn;
    return (...args: any[]): void => {
      let processedArgs = args;
      for (const fn of interceptorFns) {
        let result = fn(...processedArgs);
        if (!Array.isArray(result)) result = [result];
        processedArgs = result;
      }
      return listenerFn(...processedArgs);
    };
  }
}
