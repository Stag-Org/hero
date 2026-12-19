/**
 * Lets the agent's isolated world reach shadow roots the page created as closed, without changing anything in the
 * page's own world (#40).
 *
 * Page code calls the page's own Element.prototype.attachShadow, so Hero never sees the call. A closed root is
 * invisible to every script, this world's included. When Hero's scripts need one (a JsPath reads `shadowRoot` and gets
 * null, or the DOM recorder meets a custom element), they note the host here. The agent then asks Chrome over the
 * DevTools protocol whether the host has a closed root, resolves the root into this world and registers it.
 *
 * This world has its own copies of every prototype, so replacing the shadowRoot getter here is invisible to the page:
 * page code still sees null for a closed root, while Hero's scripts read it like an open one.
 */
interface IStaticShadowRoots {
    register(root: ShadowRoot): void;
    registerOpenRoots(): void;
    onRegistered(listener: (root: ShadowRoot) => void): void;
    noteHost(host: Element, always?: boolean): void;
    takeHosts(): Element[];
    hasHostsToCheck(): boolean;
}
declare global {
    interface Window {
        ShadowRoots: IStaticShadowRoots;
    }
    let ShadowRoots: IStaticShadowRoots;
}
export {};
