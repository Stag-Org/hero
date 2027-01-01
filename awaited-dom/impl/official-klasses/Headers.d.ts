import { IHeaders } from '../../base/interfaces/official';
import { IHeadersProperties } from '../../base/official-klasses/Headers';
export declare const { getState, setState }: {
    getState: (instance: IHeaders) => IHeadersProperties;
    setState: (instance: IHeaders, properties: Partial<IHeadersProperties>) => void;
};
declare const HeadersBaseClass: {
    new (_init?: import("../../base/interfaces/official").IHeadersInit): {
        append(name: string, value: string): Promise<void>;
        delete(name: string): Promise<void>;
        get(name: string): Promise<string | null>;
        has(name: string): Promise<boolean>;
        set(name: string, value: string): Promise<void>;
        then<TResult1 = IHeaders, TResult2 = never>(onfulfilled?: ((value: IHeaders) => (PromiseLike<TResult1> | TResult1)) | undefined | null, onrejected?: ((reason: any) => (PromiseLike<TResult2> | TResult2)) | undefined | null): Promise<TResult1 | TResult2>;
        forEach(callbackfn: (value: string, key: string, parent: IHeaders) => void, thisArg?: any): Promise<void>;
        entries(): Promise<IterableIterator<[string, string]>>;
        keys(): Promise<IterableIterator<string>>;
        values(): Promise<IterableIterator<string>>;
        [Symbol.iterator](): Iterator<[string, string]>;
    };
};
export default class Headers extends HeadersBaseClass implements IHeaders {
}
export {};
