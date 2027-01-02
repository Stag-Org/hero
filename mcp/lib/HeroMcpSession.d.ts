import Hero, { IHeroCreateOptions } from '@stag-org/hero';
export interface IHeroMcpOptions {
    /** Options for the Hero session (proxy, locale, user profile, connectionToCore...). Set by the operator only. */
    heroOptions?: IHeroCreateOptions;
    /**
     * Creates the session. Defaults to `new Hero(heroOptions)`, connected to a Core started in this process unless
     * heroOptions has a connectionToCore.
     */
    createHero?: (options: IHeroCreateOptions) => Hero;
    /** Hosts the agent may open. A host matches itself and its subdomains. Empty: any host not denied. */
    allowDomains?: string[];
    /** Hosts the agent may never open, also when a page navigates there. */
    denyDomains?: string[];
    /**
     * Whether the agent may open loopback, private, link-local and cloud metadata addresses (127.0.0.1, 10.0.0.0/8,
     * 169.254.169.254, fd00::/8...) and local names (localhost, *.internal, names without a dot). Default true, except
     * over the HTTP transport (startHttpServer), where it's false.
     */
    allowPrivateNetwork?: boolean;
    /** Pages (top-level documents) one session may load. Default: no limit. */
    maxPages?: number;
    /** Characters a snapshot may return. Default 15000. */
    maxSnapshotChars?: number;
    /** Characters read_markdown may return. Default 40000. */
    maxMarkdownChars?: number;
    /** Adds an `evaluate` tool that runs JavaScript in Hero's isolated world. Off by default. */
    allowJavaScript?: boolean;
    /** Milliseconds to wait for a navigation. Default 30000. */
    timeoutMs?: number;
    /** Capacity of the local Core, set by its first connection. */
    maxConcurrentClientCount?: number;
}
export declare class ToolError extends Error {
}
/** One Hero session driven by one MCP session. Created when the first tool needs a browser. */
export default class HeroMcpSession {
    readonly options: IHeroMcpOptions;
    pagesLoaded: number;
    private readonly reservations;
    private lastRef;
    private refDocument?;
    private documents;
    private hero;
    private localClient?;
    private heroPromise;
    private readonly timeoutMs;
    constructor(options?: IHeroMcpOptions);
    private queue;
    private generation;
    private readonly observed;
    enqueue<T>(fn: () => Promise<T>): Promise<T>;
    private observe;
    getHero(): Promise<Hero>;
    close(): Promise<void>;
    navigate(url: string): Promise<string>;
    back(): Promise<string>;
    snapshot(ref?: number): Promise<string>;
    readMarkdown(fullPage?: boolean): Promise<string>;
    screenshot(): Promise<Buffer>;
    evaluate(expression: string): Promise<string>;
    click(ref: number): Promise<string>;
    type(ref: number, text: string, submit?: boolean, clear?: boolean): Promise<string>;
    select(ref: number, value: string): Promise<string>;
    scroll(direction?: 'up' | 'down', ref?: number): Promise<string>;
    waitFor(condition: {
        text?: string;
        ref?: number;
        navigation?: boolean;
    }, timeoutMs?: number): Promise<string>;
    listTabs(): Promise<string>;
    switchTab(index: number): Promise<string>;
    getCookies(): Promise<string>;
    /** Whether the agent may open a URL: http(s) only, on a host the domain rules allow. */
    isDomainAllowed(url: string): boolean;
    /**
     * Where a tab may be: a URL the agent may open, about:blank (a new tab) or Chrome's own page for a load that
     * failed (its document's URL; the tab keeps the URL that failed).
     */
    private isLocationAllowed;
    private assertDomainAllowed;
    private assertPageBudget;
    private getTab;
    private resolveRef;
    private getElement;
    /** Runs an action on a ref, then follows a navigation or new tab it caused, applying the domain rules. */
    private act;
    /** After a navigation the agent didn't ask for by URL: go back if it broke a rule. */
    private checkLocation;
    /**
     * If the tab is on a page the domain rules don't allow, closes it for a new blank tab (so the page isn't in any
     * tab's history either) and throws.
     */
    private leaveIfNotAllowed;
    private documentTime;
    private waitForPage;
    /** Every tool that reports a page ends here, so this applies the domain rules to where the tab is now. */
    private describePage;
}
