declare const _default: {
    disableMitm: boolean;
    showChrome: boolean;
    displayMode: "headed" | "headless" | "virtual";
    virtualDisplaySize: [number, number];
    noChromeSandbox: boolean;
    useRemoteDebuggingPort: boolean;
    disableGpu: boolean;
    defaultChromeId: string;
    useRosettaChromeOnMac: boolean;
};
export default _default;
export declare function parseDisplayMode(value: string | undefined): 'headless' | 'headed' | 'virtual' | undefined;
