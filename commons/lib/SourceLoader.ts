import * as fs from 'fs';
import { URL } from 'url';
import ISourceCodeLocation from '../interfaces/ISourceCodeLocation';
import { SourceMapSupport } from './SourceMapSupport';

export default class SourceLoader {
  private static sourceLines: { [source: string]: string[] } = {};
  private static fileContentsCache: { [filepath: string]: string | null } = {};

  static resetCache(): void {
    this.sourceLines = {};
    this.fileContentsCache = {};
  }

  static clearFileCache(filepath: string): void {
    const key = SourceMapSupport.getCacheKey(filepath);
    delete this.fileContentsCache[key];
    delete this.sourceLines[key];
    SourceMapSupport.clearCache(filepath);
  }

  static getSource(
    codeLocation: ISourceCodeLocation,
  ): (ISourceCodeLocation & { code: string }) | null {
    if (!codeLocation) return null;

    const sourcePosition = SourceMapSupport.getOriginalSourcePosition(codeLocation, true);
    const source = sourcePosition.source ?? sourcePosition.filename;
    if (!source) return null;

    const key = SourceMapSupport.getCacheKey(source);
    const code = sourcePosition.content;
    if (!this.sourceLines[key]) {
      const file = code || this.getFileContents(source);
      if (!file) return null;
      this.sourceLines[key] = file.split(/\r?\n/);
    }

    const line = this.sourceLines[key][sourcePosition.line - 1];
    return line === undefined ? null : { ...sourcePosition, source, code: line };
  }

  static getSourceLines(codeLocation: ISourceCodeLocation): string[] {
    if (!codeLocation) return [];

    const source = this.getSource(codeLocation);
    if (source?.source) return this.sourceLines[SourceMapSupport.getCacheKey(source.source)];
    return [];
  }

  static getFileContents(filepath: string, cache = true): string | null {
    if (!filepath) return null;
    const cacheKey = SourceMapSupport.getCacheKey(filepath);
    if (cache && cacheKey in this.fileContentsCache) return this.fileContentsCache[cacheKey];

    // Trim the path to make sure there is no extra whitespace.
    let lookupFilepath: string | URL = filepath.trim();
    if (filepath.startsWith('file://')) {
      lookupFilepath = new URL(filepath);
    }

    let data: string | null = null;
    try {
      data = fs.readFileSync(lookupFilepath, 'utf8');
    } catch {
      // couldn't read
    }
    if (cache) {
      this.fileContentsCache[cacheKey] = data;
    }
    return data;
  }

  static setFileContents(filepath: string, data: string): void {
    const cacheKey = SourceMapSupport.getCacheKey(filepath);
    this.fileContentsCache[cacheKey] = data;
    delete this.sourceLines[cacheKey];
  }
}
