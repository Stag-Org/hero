export default class LruCache<T> {
  private cache: Map<string, T>;

  constructor(private max = 10) {
    this.cache = new Map();
  }

  public get(key: string): T | undefined {
    const item = this.cache.get(key);
    if (this.cache.has(key)) {
      // refresh key
      this.cache.delete(key);
      this.cache.set(key, item as T);
    }
    return item;
  }

  public remove(key: string): void {
    this.cache.delete(key);
  }

  public set(key: string, val: T): void {
    // refresh key
    if (this.cache.has(key)) this.cache.delete(key);
    // evict oldest
    else if (this.cache.size === this.max) {
      const oldest = this.first();
      if (oldest !== undefined) this.cache.delete(oldest);
    }
    this.cache.set(key, val);
  }

  private first(): string | undefined {
    return this.cache.keys().next().value;
  }
}
