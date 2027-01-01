import { INodeList } from '../../base/interfaces/official';
import { ISuperNode } from '../../base/interfaces/super';
import { INodeListProperties } from '../../base/official-klasses/NodeList';
export declare const { getState, setState }: {
    getState: (instance: INodeList) => INodeListProperties;
    setState: (instance: INodeList, properties: Partial<INodeListProperties>) => void;
};
declare const NodeListBaseClass: {
    new (): {
        [index: number]: ISuperNode;
        get length(): Promise<number>;
        item(index: number): ISuperNode;
        then<TResult1 = INodeList, TResult2 = never>(onfulfilled?: ((value: INodeList) => (PromiseLike<TResult1> | TResult1)) | undefined | null, onrejected?: ((reason: any) => (PromiseLike<TResult2> | TResult2)) | undefined | null): Promise<TResult1 | TResult2>;
        forEach(callbackfn: (value: ISuperNode, key: number, parent: INodeList) => void, thisArg?: any): Promise<void>;
        entries(): Promise<IterableIterator<[number, ISuperNode]>>;
        keys(): Promise<IterableIterator<number>>;
        values(): Promise<IterableIterator<ISuperNode>>;
        [Symbol.iterator](): Iterator<ISuperNode>;
    };
};
export default class NodeList extends NodeListBaseClass implements INodeList {
    item(index: number): ISuperNode;
}
export {};
