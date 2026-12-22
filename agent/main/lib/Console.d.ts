import Resolvable from '@stag-org/commons/lib/Resolvable';
import TypedEventEmitter from '@stag-org/commons/lib/TypedEventEmitter';
import DevtoolsSession from './DevtoolsSession';
import { IConsoleEvents } from '@stag-org/unblocked-specification/agent/browser/IConsole';
export declare class Console extends TypedEventEmitter<IConsoleEvents> {
    devtoolsSession: DevtoolsSession;
    secretKey: string | undefined;
    isReady?: Resolvable<void>;
    private readonly events;
    private clientIdToTargetId;
    constructor(devtoolsSession: DevtoolsSession, secretKey: string | undefined);
    initialize(): Promise<void>;
    isConsoleRegisterUrl(url: string): boolean;
    registerFrameId(url: string, frameId: string): void;
    injectCallbackIntoScript(script: string): string;
    private handleConsoleMessage;
}
