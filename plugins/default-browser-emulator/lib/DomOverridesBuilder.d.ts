import { IFrame } from '@stag-org/unblocked-specification/agent/browser/IFrame';
import INewDocumentInjectedScript from '../interfaces/INewDocumentInjectedScript';
import IBrowserEmulatorConfig, { InjectedScript } from '../interfaces/IBrowserEmulatorConfig';
export declare const emulatorScriptNamePattern: RegExp;
export default class DomOverridesBuilder {
    private readonly config?;
    /**
     * The name the emulator's script carries in stack traces (its `//# sourceURL`). The error override drops stack
     * lines that contain it, so a page never sees it. Each session gets its own, shaped like an ordinary bundle file,
     * so a name that ever escaped would neither be a Hero marker nor link two sessions (#43).
     */
    readonly scriptName: string;
    /**
     * The key that makes `Function.prototype.toString(key)` return the scripts' shared storage. Random per session,
     * and never used as a script name, so it can't leak through a stack trace (#43).
     */
    readonly hiddenKey: string;
    private readonly scriptsByName;
    private readonly alwaysPageScripts;
    private readonly alwaysWorkerScripts;
    private workerOverrides;
    constructor(config?: IBrowserEmulatorConfig);
    /**
     * Whether there is anything to inject. Without a script, nothing is injected at all: the shared utilities alone
     * replace Function.prototype.toString (native mode, #45).
     */
    hasScripts(type: 'page' | 'worker'): boolean;
    getWorkerOverrides(): string[];
    build(type?: 'worker' | 'service_worker' | 'shared_worker' | 'page', scriptNames?: string[]): {
        script: string;
        callbacks: NonNullable<INewDocumentInjectedScript['callback']>[];
    };
    registerWorkerOverrides(...names: InjectedScript[]): void;
    add<T = undefined>(name: InjectedScript, args?: T, registerWorkerOverride?: boolean): void;
    addPageScript(script: string, args: Record<string, any> & {
        callbackName?: string;
    }, callbackFn?: (data: string, frame: IFrame) => any): void;
    addOverrideAndUseConfig<T extends InjectedScript>(injectedScript: T, defaultConfig?: IBrowserEmulatorConfig[T], opts?: {
        registerWorkerOverride?: boolean;
    }): void;
    cleanup(): void;
    addWorkerScript(script: string, args?: any): void;
    private wrapScript;
}
export declare function getOverrideScript(name: InjectedScript, args?: any): {
    script: string;
    callbacks: INewDocumentInjectedScript['callback'][];
    scriptName: string;
};
