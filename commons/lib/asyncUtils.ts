export function debounce<T extends (...args: any[]) => void | Promise<void>>(
  func: T,
  wait: number,
  maxWait?: number,
): T {
  let timeout: NodeJS.Timeout | undefined;
  let burstStart: number | undefined;

  return function runLater(...args: any[]) {
    function later(): void {
      timeout = undefined;
      burstStart = undefined;
      void func(...args);
    }
    clearTimeout(timeout);

    const now = Date.now();
    burstStart ??= now;
    const delay = maxWait && maxWait > 0 ? Math.min(wait, maxWait - (now - burstStart)) : wait;
    timeout = setTimeout(later, Math.max(0, delay)).unref();
  } as T;
}

export function length(source: AsyncIterable<unknown>): Promise<number> {
  return (async () => {
    let count = 0;

    for await (const _ of source) count++;

    return count;
  })();
}

export function all<T>(source: AsyncIterable<T>): Promise<T[]> {
  return (async () => {
    const results: T[] = [];

    for await (const x of source) results.push(x);

    return results;
  })();
}

export function first<T>(source: AsyncIterable<T>): Promise<T | undefined> {
  return (async () => {
    for await (const entry of source) return entry;
  })();
}

export function last<T>(source: AsyncIterable<T>): Promise<T | undefined> {
  return (async () => {
    let item: T | undefined;
    for await (const entry of source) item = entry;
    return item;
  })();
}
