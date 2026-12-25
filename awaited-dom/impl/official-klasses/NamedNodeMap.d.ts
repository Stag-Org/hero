import { INamedNodeMap, IAttr } from '../../base/interfaces/official';
import { INamedNodeMapProperties } from '../../base/official-klasses/NamedNodeMap';
export declare const { getState, setState }: {
    getState: (instance: INamedNodeMap) => INamedNodeMapProperties;
    setState: (instance: INamedNodeMap, properties: Partial<INamedNodeMapProperties>) => void;
};
declare const NamedNodeMapBaseClass: {
    new (): {
        [index: number]: IAttr;
        get length(): Promise<number>;
        getNamedItem(qualifiedName: string): Promise<IAttr | null>;
        getNamedItemNS(namespace: string | null, localName: string): Promise<IAttr | null>;
        item(index: number): Promise<IAttr | null>;
        then<TResult1 = INamedNodeMap, TResult2 = never>(onfulfilled?: ((value: INamedNodeMap) => (PromiseLike<TResult1> | TResult1)) | undefined | null, onrejected?: ((reason: any) => (PromiseLike<TResult2> | TResult2)) | undefined | null): Promise<TResult1 | TResult2>;
        [Symbol.iterator](): Iterator<IAttr>;
    };
};
export default class NamedNodeMap extends NamedNodeMapBaseClass implements INamedNodeMap {
}
export {};
