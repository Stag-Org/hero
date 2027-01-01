export type IDisplayMode = 'headless' | 'headed' | 'virtual';
export declare const displayModes: IDisplayMode[];
export declare const xvfbPackages: string[];
/**
 * An Xvfb display that headed Chrome draws on when no real display exists (displayMode "virtual").
 *
 * One display serves every browser in this process. It starts when the first browser needs it and
 * stops when the last one releases it. Its screen is sized to fit the largest screen Hero emulates.
 */
export default class VirtualDisplay {
    private static instance?;
    display?: string;
    readonly width: number;
    readonly height: number;
    private users;
    private process?;
    private startPromise?;
    private stopPromise?;
    get pid(): number | undefined;
    private constructor();
    private start;
    private stop;
    private readonly killProcess;
    /** The display this process runs, while one runs. */
    static get current(): VirtualDisplay | undefined;
    static acquire(): Promise<VirtualDisplay>;
    static release(display: VirtualDisplay): Promise<void>;
    /** Throws with install instructions when virtual mode can't run on this host. */
    static assertSupported(): Promise<void>;
    static findXvfb(): Promise<string | null>;
}
