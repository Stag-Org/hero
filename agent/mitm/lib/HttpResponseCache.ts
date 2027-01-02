import IHttpHeaders from '@stag-org/unblocked-specification/agent/net/IHttpHeaders';

// TODO: implement max-age and last-modified cache control https://tools.ietf.org/id/draft-ietf-httpbis-cache-01.html
export default class HttpResponseCache {
  private readonly cache = new Map<string, IResource>();
  private readonly accessList: string[] = [];

  constructor(readonly maxItems = 500) {}

  public get(url: string): IResource | null {
    const entry = this.cache.get(url);
    if (entry) {
      this.recordAccess(url);
    }
    return entry ?? null;
  }

  public add(url: string, file: Buffer, headers: IHttpHeaders): void {
    // A changed response supersedes the previous validator even when the new
    // representation cannot be shared or has no ETag.
    this.remove(url);
    const resource = { file, representationHeaders: {} } as IResource;
    for (const [key, value] of Object.entries(headers)) {
      const lower = key.toLowerCase();
      const val = Array.isArray(value) ? value.join(', ') : value;
      // This cache is URL-keyed and cannot select a variant.
      if (lower === 'vary' && val.trim()) return;
      if (
        [
          'content-disposition',
          'content-language',
          'content-location',
          'last-modified',
          'etag',
          'cache-control',
          'expires',
          'accept-ranges',
          'content-security-policy',
          'x-content-type-options',
        ].includes(lower)
      ) {
        resource.representationHeaders[key] = value;
      }

      if (lower === 'etag') {
        resource.etag = val;
      }
      if (lower === 'content-encoding') {
        resource.encoding = val;
      }
      if (lower === 'content-type') {
        resource.contentType = val;
      }
      if (lower === 'expires') {
        resource.expires = val;
      }
      if (lower === 'last-modified') {
        resource.lastModified = val;
      }
      if (lower === 'cache-control') {
        resource.cacheControl = val;
        if (/(?:^|,)\s*(?:no-store|private)\s*(?:=|,|$)/i.test(val)) {
          return;
        }
      }
    }
    if (!resource.etag) return;

    this.cache.set(url, resource);
    this.recordAccess(url);
    this.cleanCache();
  }

  public remove(url: string): void {
    if (!this.cache.delete(url)) return;
    const index = this.accessList.indexOf(url);
    if (index >= 0) this.accessList.splice(index, 1);
  }

  private recordAccess(url: string): void {
    const idx = this.accessList.indexOf(url);
    if (idx >= 0) {
      this.accessList.splice(idx, 1);
    }
    this.accessList.unshift(url);
  }

  private cleanCache(): void {
    if (this.accessList.length > this.maxItems) {
      const toDelete = this.accessList.slice(this.maxItems);
      this.accessList.length = this.maxItems;
      for (const url of toDelete) {
        this.cache.delete(url);
      }
    }
  }
}

interface IResource {
  file: Buffer;
  representationHeaders: IHttpHeaders;
  etag: string;
  cacheControl: string;
  contentType: string;
  lastModified: string;
  expires: string;
  encoding: string;
}
