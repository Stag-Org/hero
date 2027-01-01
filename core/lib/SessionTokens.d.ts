/**
 * A session token is returned only to the connection that created a session. Another connection must present it
 * to resume the session or read its data. Core stores only a hash of it.
 */
export declare function createSessionToken(): string;
export declare function hashSessionToken(token: string): string;
export declare function isSessionTokenMatch(token: unknown, expectedHash: string | undefined): boolean;
