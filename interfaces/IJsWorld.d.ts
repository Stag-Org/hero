/**
 * Where JavaScript supplied by the caller runs in a page.
 *
 * - `isolated`: Hero's own isolated world. It shares the DOM with the page but not its JavaScript
 *   globals, so the page can't see the code run or change what it returns. Page-defined globals
 *   (such as `window.__NEXT_DATA__`) don't exist here.
 * - `main`: the page's own world, next to the site's scripts. Use it to read page globals or call
 *   page functions. The site can observe it.
 */
type IJsWorld = 'isolated' | 'main';
export default IJsWorld;
export interface IJsWorldOptions {
    /** Where to run the expression. Defaults to the session's `defaultJsWorld`, else `isolated`. */
    world?: IJsWorld;
}
export declare const mainWorldHint = "Page-defined globals and functions only exist in the page's main world. Pass { world: \"main\" } to read them.";
