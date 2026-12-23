import { ILookalikeFonts } from './lookalikeFonts';
/**
 * Gives a Chrome on a Linux host the fonts of the system it claims (#265). Each font set is a folder of links to free
 * look-alike fonts installed on the host, and a fontconfig file that renames each one to the claimed font's name and
 * hides every other font. Chrome launched with FONTCONFIG_FILE set to it finds only those fonts.
 */
export default class FontSets {
    static baseDir: string;
    private static hostFaces?;
    private static readonly fontconfigFileByKey;
    /**
     * The fontconfig file for a system's fonts, or null when the host can't provide them (not Linux, fontconfig's
     * tools missing, or the look-alike fonts not installed). Then Chrome keeps the host's fonts.
     */
    static getFontconfigFile(osName: string, claimedFamilies: string[]): string | null;
    static lookalikesFor(os: 'mac' | 'windows'): ILookalikeFonts;
    private static createFontSet;
    private static scanRule;
    private static facesOf;
    private static readHostFaces;
}
