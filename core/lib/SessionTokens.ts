import { createHash, randomBytes, timingSafeEqual } from 'crypto';

/**
 * A session token is returned only to the connection that created a session. Another connection must present it
 * to resume the session or read its data. Core stores only a hash of it.
 */
export function createSessionToken(): string {
  return randomBytes(24).toString('base64url');
}

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function isSessionTokenMatch(token: unknown, expectedHash: string | undefined): boolean {
  if (typeof token !== 'string' || !token || typeof expectedHash !== 'string' || !expectedHash) {
    return false;
  }
  const actual = Buffer.from(hashSessionToken(token), 'hex');
  const expected = Buffer.from(expectedHash, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
