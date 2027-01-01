import type { FiltersEngine } from '@ghostery/adblocker';
/** Lists a short name stands for. Any other entry must be an http(s) URL of a list in EasyList syntax. */
export declare const knownLists: Record<string, string>;
export declare const defaultLists: string[];
export declare const updateCommand = "pnpm add @stag-org/ad-blocker-plugin && pnpm exec hero-ad-blocker update";
interface IListsManifest {
    [listId: string]: {
        url: string;
        downloadedAt: string;
        bytes: number;
    };
}
export declare class MissingFilterListsError extends Error {
    constructor(dataDir: string, missing: string[]);
}
export declare function getAdBlockerDir(dataDir: string): string;
/** A file-safe id for a list: its short name, or a name derived from its URL. */
export declare function getListId(list: string): string;
/**
 * The compiled engine for these lists, shared by every session of this process (matching is read-only). It is read
 * from the engine file the update command wrote, or compiled from the downloaded lists. Never downloads anything.
 */
export declare function loadEngine(dataDir: string, lists?: string[]): FiltersEngine;
/** Downloads the lists into dataDir and writes the compiled engine beside them. */
export declare function updateLists(dataDir: string, lists?: string[]): Promise<{
    engineFile: string;
    networkFilters: number;
    lists: IListsManifest;
}>;
/**
 * Downloads the lists again in the background when the oldest was downloaded more than refreshHours ago. The
 * session that triggers it keeps the engine it has; later sessions get the new one.
 */
export declare function refreshIfStale(dataDir: string, lists: string[], refreshHours: number, onError: (error: Error) => void): void;
export {};
