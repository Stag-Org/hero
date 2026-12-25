import { ISuperNodeList, ISuperNode } from '../../base/interfaces/super';
import { ISuperNodeListProperties } from '../../base/super-klasses/SuperNodeList';
export declare const { getState, setState }: {
    getState: (instance: ISuperNodeList) => ISuperNodeListProperties;
    setState: (instance: ISuperNodeList, properties: Partial<ISuperNodeListProperties>) => void;
};
declare const SuperNodeListBaseClass: {
    new (): {
        [index: number]: ISuperNode;
        get length(): Promise<number>;
        item(index: number): ISuperNode;
        then<TResult1 = ISuperNodeList, TResult2 = never>(onfulfilled?: ((value: ISuperNodeList) => (PromiseLike<TResult1> | TResult1)) | undefined | null, onrejected?: ((reason: any) => (PromiseLike<TResult2> | TResult2)) | undefined | null): Promise<TResult1 | TResult2>;
        forEach(callbackfn: (value: ISuperNode, key: number, parent: ISuperNodeList) => void, thisArg?: any): Promise<void>;
        entries(): Promise<IterableIterator<[number, ISuperNode]>>;
        keys(): Promise<IterableIterator<number>>;
        values(): Promise<IterableIterator<ISuperNode>>;
        [Symbol.iterator](): Iterator<ISuperNode>;
        readonly value: Promise<string>;
    };
};
export default class SuperNodeList extends SuperNodeListBaseClass implements ISuperNodeList {
    constructor();
    item(index: number): ISuperNode;
}
export {};
