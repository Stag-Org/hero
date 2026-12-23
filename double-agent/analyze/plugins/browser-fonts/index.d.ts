import Plugin from '@double-agent/analyze/lib/Plugin';
import BaseCheck from '@double-agent/analyze/lib/checks/BaseCheck';
import IFontProfile from '@double-agent/collect-browser-fonts/interfaces/IProfile';
/**
 * The fonts a page finds by measuring text must be the claimed operating system's: a font the reference doesn't
 * have (eg a Linux font under a macOS user agent) or one it has that's missing are both flagged.
 */
export default class BrowserFonts extends Plugin {
    initialize(profiles: IFontProfile[]): void;
    runIndividual(profile: IFontProfile): import("@double-agent/analyze/lib/Plugin").IResultFlag[];
}
export declare function createChecks(profile: IFontProfile): BaseCheck[];
