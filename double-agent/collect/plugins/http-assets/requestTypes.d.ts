import IRequestContext from '@double-agent/collect/interfaces/IRequestContext';
import ResourceType from '@double-agent/collect/interfaces/ResourceType';
export declare const requestTypes: {
    [path: string]: {
        type: ResourceType;
        contentType: string;
    };
};
export declare function sendRequestType(ctx: IRequestContext, pathname: string, icon: Buffer): void;
/**
 * The page that makes the script-driven requests. It's ready once they have all been sent (or failed): a few seconds,
 * because prefetches and prerenders start when the browser decides to.
 */
export declare function requestTypesPage(ctx: IRequestContext): string;
/**
 * 103 Early Hints: before the page, the server asks the browser to preload a script the page itself never loads.
 * Chrome acts on early hints for navigations over HTTP/2 and later only.
 */
export declare function sendEarlyHintsPage(ctx: IRequestContext): void;
/**
 * A page loaded, then reloaded by its own script: the second request is the reload.
 */
export declare function reloadPage(ctx: IRequestContext): string;
/**
 * A page that goes forward to another, which goes back: the second request for this page is the back navigation
 * (unless the browser restores it from its back/forward cache, which sends no request).
 */
export declare function backForwardPage(ctx: IRequestContext): string;
export declare function backPage(): string;
/**
 * A form whose submit button is the "next page" element: the runner clicks it, and the browser navigates to the next
 * page with a form GET. The next page's query string is in hidden fields, in order, so submitting
 * the form lands on exactly the address runners wait for.
 */
export declare function formPage(ctx: IRequestContext): string;
export declare function formTargetPage(ctx: IRequestContext): string;
