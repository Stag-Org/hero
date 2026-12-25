/**
 * Free fonts that stand in for each operating system's own fonts on a Linux host (#265). Apple's and Microsoft's
 * fonts can't be shipped, so each name a page can find on the claimed system is answered by a free font under that
 * name: a metric-compatible one where it exists (Liberation, Carlito, Caladea, URW), else one of similar style. The
 * sources come from the Ubuntu/Debian packages in `lookalikeFontPackages`.
 *
 * Within one system every name has its own source font where possible, so two names don't measure the same.
 */
export declare const lookalikeFontPackages: string[];
export type ILookalikeFonts = {
    [claimedFamily: string]: string;
};
export declare const macLookalikes: ILookalikeFonts;
export declare const windowsLookalikes: ILookalikeFonts;
