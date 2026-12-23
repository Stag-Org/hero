import type ITypedEventEmitter from '@stag-org/commons/interfaces/ITypedEventEmitter';
import IDevtoolsSession from './IDevtoolsSession';
export interface IWorker extends ITypedEventEmitter<IWorkerEvents> {
    id: string;
    url: string;
    devtoolsSession: IDevtoolsSession;
    type: 'service_worker' | 'shared_worker' | 'worker';
    isReady: Promise<Error | null>;
    evaluate<T>(expression: string, isInitializationScript?: boolean): Promise<T>;
    /**
     * Runs the expression once Chrome has installed all of the worker's globals, before the worker's own script runs.
     * Call it from onNewWorker, before that returns. A worker waiting for the debugger has only some of its globals:
     * Chrome adds the rest (BarcodeDetector, GPU, USB, Cache and others) when the worker starts (#305). A service worker
     * runs the expression at once instead, before those globals exist.
     */
    evaluateBeforeScriptExecution(expression: string): void;
}
export interface IWorkerEvents {
    close: null;
    'page-error': {
        error: Error;
    };
    console: {
        frameId: string;
        type: string;
        message: string;
        location: string;
    };
}
