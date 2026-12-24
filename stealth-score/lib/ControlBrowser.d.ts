import CdpPipe from './CdpPipe';
/**
 * The control: the same Chrome binary Hero uses, started the way a person starts it. No automation flags, no
 * DevTools connection, a fresh profile and the page as its only argument. Its results show what any browser
 * gets on this machine (for example SwiftShader graphics on a runner without a GPU), so those aren't blamed on
 * Hero.
 *
 * It runs with a window, except on Linux without a display (CI runs the suite under Xvfb, so it has one).
 *
 * Pages that need clicks (DoubleAgent's) are driven over --remote-debugging-pipe with the Page, DOM and Input
 * domains only: nothing is evaluated in the page and Runtime is never enabled.
 */
export default class ControlBrowser {
    private readonly executablePath;
    readonly isHeadless: boolean;
    private process;
    private userDataDir;
    private exited;
    constructor(executablePath: string);
    get mode(): string;
    open(url: string): Promise<void>;
    /**
     * Starts Chrome with a DevTools pipe and no page argument. extraArgs: only what a test page needs to load (eg,
     * --ignore-certificate-errors-spki-list for a self-signed test certificate).
     */
    openForDriving(extraArgs?: string[]): Promise<CdpPipe>;
    close(): Promise<void>;
    private launch;
}
