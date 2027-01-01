import { TraceMap } from '@jridgewell/trace-mapping';
import ISourceCodeLocation from '../interfaces/ISourceCodeLocation';
interface ISourceMap {
    url: string | null;
    map: TraceMap | null;
    rawMap: any;
}
export declare class SourceMapSupport {
    private static sourceMapCache;
    private static resolvedPathCache;
    private static cacheKeys;
    private static stackPathsToClear;
    static clearStackPath(stackPath: string): void;
    static resetCache(): void;
    static clearCache(filepath: string): void;
    static install(): void;
    static getSourceFile(filename: string): {
        path: string;
        content?: string | null;
    };
    static getOriginalSourcePosition(position: ISourceCodeLocation, includeContent?: boolean): ISourceCodeLocation & {
        name?: string;
        content?: string | null;
    };
    static retrieveSourceMap(source: string, overrideSourceRoot?: string): ISourceMap;
    private static readSourceMap;
    static getCacheKey(pathOrFileUrl: string): string;
    private static resolvePath;
    private static prepareStackTrace;
}
export {};
