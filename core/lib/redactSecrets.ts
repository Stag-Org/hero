export const redactedPassword = 'redacted';

/**
 * Removes the password from a url (eg, an upstream proxy url with credentials) so it can be logged or stored.
 */
export function redactUrlPassword(url: string): string {
  if (typeof url !== 'string' || !url.includes('@')) return url;
  try {
    const parsed = new URL(url);
    if (!parsed.password) return url;
    parsed.password = redactedPassword;
    return parsed.href.replace(/\/$/, url.endsWith('/') ? '/' : '');
  } catch {
    // not a parseable url: drop everything before the last @
    return `${redactedPassword}@${url.split('@').pop()}`;
  }
}

/**
 * Copies session options with secrets redacted, for logs and stored session records.
 */
export function redactSessionOptions<T extends { upstreamProxyUrl?: string }>(options: T): T {
  if (!options?.upstreamProxyUrl) return options;
  return { ...options, upstreamProxyUrl: redactUrlPassword(options.upstreamProxyUrl) };
}

export function isRedactedUrl(url: string | undefined): boolean {
  if (typeof url !== 'string') return false;
  try {
    return new URL(url).password === redactedPassword;
  } catch {
    return false;
  }
}
