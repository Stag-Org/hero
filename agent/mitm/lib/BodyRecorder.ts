/**
 * Keeps a copy of a request or response body for the session's records, up to a byte limit. A body over the limit
 * is still passed on in full, but none of it is kept: a recorded body is still content-encoded, so the first part of
 * one could not be decoded, and would read as if it were the whole body.
 *
 * Chunks are copied into one buffer as they arrive, so the memory kept is the body's size, however many chunks it
 * came in.
 */
export default class BodyRecorder {
  /** True once the body has passed the limit. Nothing is kept from then on. */
  public isTooLarge = false;
  private data = Buffer.alloc(0);
  private length = 0;

  constructor(private readonly maxBytes: number) {}

  public add(value: Uint8Array | string): void {
    const chunk = typeof value === 'string' ? Buffer.from(value) : value;
    if (this.isTooLarge || !chunk?.length) return;
    const length = this.length + chunk.length;
    if (length > this.maxBytes) {
      this.isTooLarge = true;
      this.data = Buffer.alloc(0);
      this.length = 0;
      return;
    }
    if (length > this.data.length) {
      // grow by doubling, so copying stays linear in the body size; never past the limit
      const size = Math.min(Math.max(length, this.data.length * 2, 16 * 1024), this.maxBytes);
      const grown = Buffer.allocUnsafe(size);
      this.data.copy(grown, 0, 0, this.length);
      this.data = grown;
    }
    this.data.set(chunk, this.length);
    this.length = length;
  }

  /** The body, or null when it was over the limit. */
  public get body(): Buffer | null {
    if (this.isTooLarge) return null;
    // don't hand out (and so keep alive) the spare room left from growing
    if (this.data.length !== this.length)
      this.data = Buffer.from(this.data.subarray(0, this.length));
    return this.data;
  }
}
