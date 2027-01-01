export default interface IBlockAdsOptions {
    /**
     * Filter lists to match against: `easylist`, `easyprivacy`, or the URL of a list in EasyList syntax. Each must
     * have been downloaded where Core runs (`pnpm exec hero-ad-blocker update`). Defaults to EasyList and EasyPrivacy.
     */
    lists?: string[];
    /**
     * URLs that are never blocked. A string matches anywhere in the URL, and `*` in it matches any run of
     * characters.
     */
    allow?: (string | RegExp)[];
}
