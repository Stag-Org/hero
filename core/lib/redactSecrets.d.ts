export declare const redactedPassword = "redacted";
/**
 * Removes the password from a url (eg, an upstream proxy url with credentials) so it can be logged or stored.
 */
export declare function redactUrlPassword(url: string): string;
/**
 * Copies session options with secrets redacted, for logs and stored session records.
 */
export declare function redactSessionOptions<T extends {
    upstreamProxyUrl?: string;
}>(options: T): T;
export declare function isRedactedUrl(url: string | undefined): boolean;
