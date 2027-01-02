// Settle the entire group so other writes and cleanup cannot outlive the caller.
export async function requireAll(inputs: Promise<unknown>[], save?: () => void): Promise<void> {
  const settled = await Promise.allSettled(inputs);
  save?.();
  const failures = settled
    .filter(result => result.status === 'rejected')
    .map(result => result.reason);
  if (failures.length) throw new AggregateError(failures, 'Required dataset tasks failed');
}

export function chromiumVersions(raw: unknown): string[] {
  // Chromium also has non-release refs, for example pre_blink_merge.
  const versions = Array.isArray(raw)
    ? raw.filter(
        (tag): tag is string => typeof tag === 'string' && /^\d+\.\d+\.\d+\.\d+$/.test(tag),
      )
    : [];
  if (!versions.length) throw new Error('No Chromium version tags found');
  return versions;
}

export function importConcurrency(raw: string | undefined): number {
  if (!raw?.trim()) return 5;
  const limit = Number(raw);
  if (!Number.isSafeInteger(limit) || limit < 1)
    throw new Error('BROWSERSTACK_PARALLEL must be a positive integer');
  return limit;
}

export function requireTunnel(start: (callback: (error?: Error) => void) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    start(error => (error ? reject(new Error('BrowserStack tunnel startup failed')) : resolve()));
  });
}
