import { IJsPath } from '@stag-org/js-path';
import ISessionMeta from '@stag-org/hero-interfaces/ISessionMeta';
import ICoreCommandRequestPayload from '@stag-org/hero-interfaces/ICoreCommandRequestPayload';
import ConnectionToHeroCore from '../connections/ConnectionToHeroCore';
import ICommandCounter from '../interfaces/ICommandCounter';
import CallsiteLocator from './CallsiteLocator';
type IInterceptorFn = (...args: any[]) => any;
export default class CoreEventHeap {
    private readonly connection;
    private readonly listenerFnById;
    private readonly listenerIdByHandle;
    private readonly eventInterceptors;
    private readonly meta;
    private readonly commandCounter;
    private readonly pendingByHandle;
    private readonly pendingDispatch;
    private pendingRegistrations;
    private callsiteLocator;
    constructor(meta: ISessionMeta, connection: ConnectionToHeroCore, commandCounter: ICommandCounter, callsiteLocator: CallsiteLocator);
    hasEventInterceptors(type: string): boolean;
    registerEventInterceptors(interceptors: {
        [type: string]: IInterceptorFn;
    }): void;
    addListener(jsPath: IJsPath | null | undefined, type: string, listenerFn: (...args: any[]) => void, options?: any, extras?: Partial<ICoreCommandRequestPayload>): Promise<void>;
    removeListener(jsPath: IJsPath | null | undefined, type: string, listenerFn: (...args: any[]) => void, options?: any, extras?: Partial<ICoreCommandRequestPayload>): void;
    private unsubscribe;
    incomingEvent(meta: ISessionMeta, listenerId: string | undefined, eventArgs: any[]): void;
    private generateListenerHandle;
    private wrapHandler;
}
export {};
