import IHttpHeaders from '@stag-org/unblocked-specification/agent/net/IHttpHeaders';

/**
 * Headers by name. The object has no prototype: a header named `constructor` or `__proto__` is a header like any
 * other, not Object.prototype's (#180).
 */
export function parseRawHeaders(rawHeaders: string[]): IHttpHeaders {
  const headers: IHttpHeaders = Object.create(null);
  for (let i = 0; i < rawHeaders.length; i += 2) {
    const key = rawHeaders[i];
    const value = rawHeaders[i + 1];
    const existing = headers[key];
    if (existing !== undefined || toLowerCase(key) === 'set-cookie') {
      if (Array.isArray(existing)) {
        existing.push(value);
      } else if (existing !== undefined) {
        headers[key] = [existing, value];
      } else {
        headers[key] = [value];
      }
    } else {
      headers[key] = value;
    }
  }
  return headers;
}

// lower-cased header names: a Map, so 'constructor' isn't Object.prototype's (#180), and bounded, since names come
// from websites
const lowerCaseMap = new Map<string, string>();

export function toLowerCase(header: string): string {
  let lower = lowerCaseMap.get(header);
  if (lower === undefined) {
    lower = header.toLowerCase();
    if (lowerCaseMap.size >= 10_000) lowerCaseMap.clear();
    lowerCaseMap.set(header, lower);
  }
  return lower;
}

/**
 * Resolves once a stream whose write() returned false can take more, or once it closes or fails (the stream's own
 * error listeners handle the error). Waiting here before writing more reads a body only as fast as the other side
 * takes it, instead of buffering the rest in memory.
 */
export function waitForDrain(stream: NodeJS.WritableStream): Promise<void> {
  const { destroyed, closed } = stream as NodeJS.WritableStream & {
    destroyed?: boolean;
    closed?: boolean;
  };
  if (destroyed || closed) return Promise.resolve();
  return new Promise(resolve => {
    const done = (): void => {
      stream.off('drain', done);
      stream.off('close', done);
      stream.off('error', done);
      resolve();
    };
    stream.on('drain', done);
    stream.on('close', done);
    stream.on('error', done);
  });
}
