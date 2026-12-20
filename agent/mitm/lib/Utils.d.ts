import IHttpHeaders from '@stag-org/unblocked-specification/agent/net/IHttpHeaders';
/**
 * Headers by name. The object has no prototype: a header named `constructor` or `__proto__` is a header like any
 * other, not Object.prototype's (#180).
 */
export declare function parseRawHeaders(rawHeaders: string[]): IHttpHeaders;
export declare function toLowerCase(header: string): string;
