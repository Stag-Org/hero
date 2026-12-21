// semver ships no types and @types/semver isn't installed: the functions used, typed here
// eslint-disable-next-line @typescript-eslint/no-require-imports,@typescript-eslint/no-var-requires
const semver: {
  satisfies(version: string, range: string, options?: { includePrerelease?: boolean }): boolean;
  inc(version: string, release: 'major' | 'minor' | 'patch'): string;
} = require('semver');

export function isSemverSatisfied(version: string, isSatisfiedByVersion: string): boolean {
  return semver.satisfies(isSatisfiedByVersion, `~${version}`, { includePrerelease: true });
}
export function nextVersion(version: string): string {
  return semver.inc(version, 'patch');
}
