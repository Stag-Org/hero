import { inspect } from 'util';
import IHttpHeaders from '@stag-org/unblocked-specification/agent/net/IHttpHeaders';
import { IHttpResponse } from '@stag-org/hero-interfaces/IHttpRequest';

/**
 * The result of `hero.request()`. The body is already decoded (gzip, deflate, br, zstd).
 */
export default class HttpResponse implements IHttpResponse {
  public readonly id: number;
  public readonly requestedUrl: string;
  public readonly url: string;
  public readonly redirectChain: string[];
  public readonly status: number;
  public readonly statusText: string;
  public readonly headers: IHttpHeaders;
  public readonly body: Buffer;
  public readonly protocol: string;
  public readonly remoteAddress: string | undefined;

  public get ok(): boolean {
    return this.status >= 200 && this.status < 300;
  }

  constructor(response: IHttpResponse) {
    this.id = response.id;
    this.requestedUrl = response.requestedUrl;
    this.url = response.url;
    this.redirectChain = response.redirectChain ?? [];
    this.status = response.status;
    this.statusText = response.statusText;
    this.headers = response.headers ?? {};
    this.body = response.body ? Buffer.from(response.body) : Buffer.alloc(0);
    this.protocol = response.protocol;
    this.remoteAddress = response.remoteAddress;
  }

  /** A response header, matched without regard to case. Repeated headers are joined with ", ". */
  public header(name: string): string | undefined {
    const lower = name.toLowerCase();
    for (const [key, value] of Object.entries(this.headers)) {
      if (key.toLowerCase() !== lower) continue;
      return Array.isArray(value) ? value.join(', ') : value;
    }
  }

  public text(): string {
    return this.body.toString('utf8');
  }

  public json<T = any>(): T {
    return JSON.parse(this.text());
  }

  [inspect.custom](): string {
    return `HttpResponse { ${this.status} ${this.url} (${this.body.length} bytes) }`;
  }
}
