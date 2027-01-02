export default class TimedCache<T> {
    #private;
    readonly cacheSeconds: number;
    set value(value: T | null);
    get value(): T | null;
    constructor(cacheSeconds: number);
}
