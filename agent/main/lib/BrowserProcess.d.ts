import IBrowserEngine from '@stag-org/unblocked-specification/agent/browser/IBrowserEngine';
import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';
import Resolvable from '@stag-org/commons/lib/Resolvable';
import { PipeTransport } from './PipeTransport';
import { WebsocketTransport } from './WebsocketTransport';
export default class BrowserProcess extends TypedEventEmitter<{
    close: void;
}> {
    private browserEngine;
    private processEnv?;
    private readonly temporaryProfile?;
    readonly transport: PipeTransport | WebsocketTransport;
    isProcessFunctionalPromise: Resolvable<boolean>;
    launchStderr: string[];
    launchStdout: string[];
    /** Resolves when Chrome itself exits (not when we fake an exit while killing it). */
    readonly exited: Resolvable<{
        code: number | null;
        signal: NodeJS.Signals | null;
    }>;
    private processKilled;
    private readonly launchedProcess;
    private remoteDebuggingUrl?;
    private closePromise?;
    /**
     * The browser's DevTools WebSocket URL when Chrome listens on a debugging port (useRemoteDebuggingPort).
     */
    get debuggingUrl(): Promise<string> | undefined;
    constructor(browserEngine: IBrowserEngine, processEnv?: NodeJS.ProcessEnv, temporaryProfile?: string);
    close(): Promise<void>;
    private closeBrowser;
    private bindCloseHandlers;
    private launch;
    private bindProcessEvents;
    /** Asks Chrome to close. Returns whether the request was sent, so it's worth waiting for Chrome to exit. */
    private gracefulCloseBrowser;
    private hasExited;
    private waitForExit;
    private killChildProcess;
    private onChildProcessExit;
    private cleanDataDir;
}
