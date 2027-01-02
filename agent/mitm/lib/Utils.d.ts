import IHttpHeaders from '@stag-org/unblocked-specification/agent/net/IHttpHeaders';
/**
 * Headers by name. The object has no prototype: a header named `constructor` or `__proto__` is a header like any
 * other, not Object.prototype's (#180).
 */
export declare function parseRawHeaders(rawHeaders: string[]): IHttpHeaders;
/**
 * A header name in lower case. Nothing is cached: names come from websites, so a cache would keep every name a
 * website sends (however long). Lower-casing a name is cheap, and one already in lower case comes back as the same
 * string.
 */
export declare function toLowerCase(header: string): string;
/**
 * Resolves once a stream whose write() returned false can take more, or once it closes or fails (the stream's own
 * error listeners handle the error). Waiting here before writing more reads a body only as fast as the other side
 * takes it, instead of buffering the rest in memory.
 */
export declare function waitForDrain(stream: NodeJS.WritableStream): Promise<void>;
export declare function requestPath(url: URL): string;
