// Session ids become part of file names, so they are limited to url-safe characters.
const sessionIdPattern = /^[0-9a-zA-Z_-]{6,64}$/;

export function isValidSessionId(sessionId: unknown): sessionId is string {
  return typeof sessionId === 'string' && sessionIdPattern.test(sessionId);
}

export function assertValidSessionId(sessionId: unknown): void {
  if (!isValidSessionId(sessionId)) {
    throw new Error(
      'Unsupported sessionId format provided. Must be 6 to 64 characters of a-z, A-Z, 0-9, dashes and underscores.',
    );
  }
}
