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
    delete this.fileContentsCache[filepath];
  }

  static getSource(
    codeLocation: ISourceCodeLocation,
  ): (ISourceCodeLocation & { code: string }) | null {
    if (!codeLocation) return null;

    const sourcePosition = SourceMapSupport.getOriginalSourcePosition(codeLocation, true);
    const source = sourcePosition.source;
    if (!source) return null;

    const code = sourcePosition.content;
    if (!this.sourceLines[source]) {
      const file = code || this.getFileContents(source);
      if (!file) return null;
      this.sourceLines[source] = file.split(/\r?\n/);
    }

    (sourcePosition as any).code = this.sourceLines[source][sourcePosition.line - 1];
    return sourcePosition as any;
  }

  static getSourceLines(codeLocation: ISourceCodeLocation): string[] {
    if (!codeLocation) return [];

    const source = this.getSource(codeLocation);
    if (source?.code && source.source) return this.sourceLines[source.source];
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
    } catch (err) {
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
  }
}
