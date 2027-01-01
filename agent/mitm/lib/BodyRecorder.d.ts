/**
 * Keeps a copy of a request or response body for the session's records, up to a byte limit. A body over the limit
 * is still passed on in full, but none of it is kept: a recorded body is still content-encoded, so the first part of
 * one could not be decoded, and would read as if it were the whole body.
 *
 * Chunks are copied into one buffer as they arrive, so the memory kept is the body's size, however many chunks it
 * came in.
 */
export default class BodyRecorder {
    private readonly maxBytes;
    /** True once the body has passed the limit. Nothing is kept from then on. */
    isTooLarge: boolean;
    private data;
    private length;
    constructor(maxBytes: number);
    add(value: Uint8Array | string): void;
    /** The body, or null when it was over the limit. */
    get body(): Buffer | null;
}
