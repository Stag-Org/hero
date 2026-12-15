export default class TimedCache<T> {
  public set value(value: T | null) {
    this.#value = value;
    if (value !== null) {
      this.#expireTime = Date.now() + this.cacheSeconds * 1e3;
    }
  }

  public get value(): T | null {
    if (this.#expireTime && this.#expireTime < Date.now()) this.#value = null;
    return this.#value;
  }

  #value: T | null = null;
  #expireTime?: number;

  constructor(readonly cacheSeconds: number) {}
}
