import ICommandMeta from '@stag-org/hero-interfaces/ICommandMeta';
import { IJsPath } from '@stag-org/js-path';
import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';
import ICommandMarker from '@stag-org/unblocked-agent/interfaces/ICommandMarker';
import ICoreCommandRequestPayload from '@stag-org/hero-interfaces/ICoreCommandRequestPayload';
import { IRemoteEmitFn } from '../interfaces/IRemoteEventListener';
import SessionDb from '../dbs/SessionDb';
export type ICommandPresetMeta = Pick<ICoreCommandRequestPayload, 'startTime' | 'sendTime' | 'activeFlowHandlerId' | 'flowCommandId' | 'commandId' | 'callsite' | 'retryNumber'>;
export default class Commands extends TypedEventEmitter<{
    start: ICommandMeta;
    finish: ICommandMeta;
    pause: void;
    resume: void;
}> implements ICommandMarker {
    readonly db: SessionDb;
    get history(): ICommandMeta[];
    get last(): ICommandMeta | undefined;
    get lastId(): number | undefined;
    get length(): number;
    requiresScriptRestart: boolean;
    presetMeta: ICommandPresetMeta | null;
    private listenersById;
    private listenerIdCounter;
    private commandLockPromise;
    private defaultWaitForLocationCommandId;
    constructor(db: SessionDb);
    getStartingCommandIdFor(marker: 'waitForLocation'): number;
    waitForCommandLock(): Promise<void>;
    pause(): void;
    cancelPausedCommands(): void;
    resume(): void;
    create(tabId: number | undefined, frameId: number | undefined, startNavigationId: number | undefined, commandName: string, args: any[], presetCommandMeta: ICommandPresetMeta | null): ICommandMeta;
    onStart(commandMeta: ICommandMeta, startDate: number): void;
    willRunCommand(newCommand: ICommandMeta): void;
    onFinished(commandMeta: ICommandMeta, result: any, endNavigationId: number | undefined): void;
    getCommandForTimestamp(lastCommand: ICommandMeta, timestamp: number): ICommandMeta;
    observeRemoteEvents(type: string, emitFn: IRemoteEmitFn, jsPath?: IJsPath, tabId?: number, frameId?: number): IRemoteListenerDetails;
    takeRemoteEventListener(listenerId: string): IRemoteListenerDetails | undefined;
    getRemoteEventListener(listenerId: string): IRemoteListenerDetails | undefined;
    private onRemoteEvent;
}
interface IRemoteListenerDetails {
    id: string;
    listenFn: (...eventArgs: any[]) => any;
    type: string;
    jsPath?: IJsPath;
}
export {};
