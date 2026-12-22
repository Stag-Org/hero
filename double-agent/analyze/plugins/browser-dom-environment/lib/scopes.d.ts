import BaseCheck from '@double-agent/analyze/lib/checks/BaseCheck';
import IBaseProfile from '@double-agent/collect/interfaces/IBaseProfile';
/**
 * The workers and iframes DoubleAgent dumps besides the main window (collect plugin browser-dom-environment), by the
 * profile file suffix they are saved under. Their checks are named `<scope>:<path>`.
 */
export declare const scopesBySuffix: {
    readonly 'https-dedicated-worker': "dedicatedWorker";
    readonly 'https-shared-worker': "sharedWorker";
    readonly 'https-service-worker': "serviceWorker";
    readonly 'https-iframe': "iframe";
    readonly 'https-iframe-sandbox': "iframeSandbox";
    readonly 'https-iframe-cross-domain': "iframeCrossDomain";
};
export declare function scopeOfPath(path: string): string | undefined;
/**
 * Checks for every scope the profile has: the scope's own objects (compared with the reference's same scope), and
 * whether its navigator values agree with the main window's.
 */
export declare function createScopeChecks(profile: IBaseProfile<any>): BaseCheck[];
export declare function readValue(descriptor: any): string | undefined;
