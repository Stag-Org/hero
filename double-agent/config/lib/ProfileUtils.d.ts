/**
 * A profile folder is named after its user agent id, plus "@<machine>" when several machines profiled the same user
 * agent (eg mac-os-15--chrome-158-0@studio).
 */
export declare function userAgentIdFromProfileDir(profileDirName: string): string;
export declare function extractProfilePathsMap(profileDir: string, userAgentId: string, profilePathsMap?: IProfilePathsMap): IProfilePathsMap;
export declare function importProfile<TProfile>(profilePath: IProfilePath): TProfile;
export interface IProfilePathsMap {
    [pluginId: string]: {
        [userAgentId: string]: IProfilePath;
    };
}
export type IProfilePath = string | {
    [filenameSuffix: string]: string;
};
