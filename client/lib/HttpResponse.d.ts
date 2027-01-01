import { inspect } from 'util';
import IHttpHeaders from '@stag-org/unblocked-specification/agent/net/IHttpHeaders';
import { IHttpResponse } from '@stag-org/hero-interfaces/IHttpRequest';
/**
 * The result of `hero.request()`. The body is already decoded (gzip, deflate, br, zstd).
 */
export default class HttpResponse implements IHttpResponse {
    readonly id: number;
    readonly requestedUrl: string;
    readonly url: string;
    readonly redirectChain: string[];
    readonly status: number;
    readonly statusText: string;
    readonly headers: IHttpHeaders;
    readonly body: Buffer;
    readonly protocol: string;
    readonly remoteAddress: string | undefined;
    get ok(): boolean;
    constructor(response: IHttpResponse);
    /** A response header, matched without regard to case. Repeated headers are joined with ", ". */
    header(name: string): string | undefined;
    text(): string;
    json<T = any>(): T;
    [inspect.custom](): string;
}
