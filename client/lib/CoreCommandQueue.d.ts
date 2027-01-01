import ISessionMeta from '@stag-org/hero-interfaces/ISessionMeta';
import { CanceledPromiseError } from '@stag-org/commons/interfaces/IPendingWaitEvent';
import ISessionCreateOptions from '@stag-org/hero-interfaces/ISessionCreateOptions';
import ISourceCodeLocation from '@stag-org/commons/interfaces/ISourceCodeLocation';
import ConnectionToHeroCore from '../connections/ConnectionToHeroCore';
import ICommandCounter from '../interfaces/ICommandCounter';
import CallsiteLocator from './CallsiteLocator';
export default class CoreCommandQueue {
    static maxCommandRetries: number;
    mode: ISessionCreateOptions['mode'];
    get lastCommandId(): number | undefined;
    get lastCommand(): CoreCommandQueue['internalState']['lastCommand'];
    get commandMetadata(): Record<string, any> | undefined;
    get retryingCommand(): CoreCommandQueue['internalState']['retryingCommand'];
    set retryingCommand(commandMeta: CoreCommandQueue['internalState']['retryingCommand']);
    get nextCommandId(): number | undefined;
    private static readonly failures;
    recordFailure(error: Error, command: CoreCommandQueue['internalState']['lastCommand']): void;
    failedCommandFor(error: Error): CoreCommandQueue['internalState']['lastCommand'];
    get shouldRetryCommands(): boolean;
    set shouldRetryCommands(shouldRetry: boolean);
    private readonly internalState;
    private readonly commandCounter;
    private readonly sessionMarker;
    private readonly meta?;
    private readonly connection;
    private flushOnTimeout?;
    private flushes;
    private callsiteLocator;
    private get internalQueue();
    constructor(meta: (ISessionMeta & {
        sessionName?: string;
    }) | null, connection: ConnectionToHeroCore, commandCounter: ICommandCounter | null, callsiteLocator: CallsiteLocator, internalState?: CoreCommandQueue['internalState']);
    setCommandMetadata(metadata: Record<string, any>): void;
    registerCommandRetryHandlerFn(handlerFn: CoreCommandQueue['internalState']['commandRetryHandlerFns'][0]): void;
    intercept<T>(interceptCommandFn: (meta: ISessionMeta, command: string, ...args: any[]) => any, runCommandsToInterceptFn: () => Promise<T>): Promise<T>;
    record(command: {
        command: string;
        args: any[];
        commandId?: number;
    }): void;
    private flushInBackground;
    flush(): Promise<void>;
    runOutOfBand<T>(command: string, ...args: any[]): Promise<T>;
    run<T>(command: string, ...args: any[]): Promise<T>;
    reset(): void;
    willStop(): void;
    stop(cancelError: CanceledPromiseError): void;
    createSharedQueue(meta: ISessionMeta & {
        sessionName?: string;
    }): CoreCommandQueue;
    appendTrace(error: Error, startingTrace: string): void;
    decorateErrorStack(error: Error, callsite?: ISourceCodeLocation[]): void;
    private sendRequest;
    private tryRetryCommand;
    private shouldRetryCommand;
}
