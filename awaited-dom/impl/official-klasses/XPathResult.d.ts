import { IXPathResult } from '../../base/interfaces/official';
import { ISuperNode } from '../../base/interfaces/super';
import { IXPathResultProperties } from '../../base/official-klasses/XPathResult';
export declare const { getState, setState }: {
    getState: (instance: IXPathResult) => IXPathResultProperties;
    setState: (instance: IXPathResult, properties: Partial<IXPathResultProperties>) => void;
};
declare const XPathResultBaseClass: {
    new (): {
        readonly ANY_TYPE: number;
        readonly ANY_UNORDERED_NODE_TYPE: number;
        readonly BOOLEAN_TYPE: number;
        readonly FIRST_ORDERED_NODE_TYPE: number;
        readonly NUMBER_TYPE: number;
        readonly ORDERED_NODE_ITERATOR_TYPE: number;
        readonly ORDERED_NODE_SNAPSHOT_TYPE: number;
        readonly STRING_TYPE: number;
        readonly UNORDERED_NODE_ITERATOR_TYPE: number;
        readonly UNORDERED_NODE_SNAPSHOT_TYPE: number;
        get booleanValue(): Promise<boolean>;
        get invalidIteratorState(): Promise<boolean>;
        get numberValue(): Promise<number>;
        get resultType(): Promise<number>;
        get singleNodeValue(): ISuperNode;
        get snapshotLength(): Promise<number>;
        get stringValue(): Promise<string>;
        iterateNext(): ISuperNode;
        snapshotItem(index: number): ISuperNode;
        then<TResult1 = IXPathResult, TResult2 = never>(onfulfilled?: ((value: IXPathResult) => (PromiseLike<TResult1> | TResult1)) | undefined | null, onrejected?: ((reason: any) => (PromiseLike<TResult2> | TResult2)) | undefined | null): Promise<TResult1 | TResult2>;
    };
    readonly ANY_TYPE: number;
    readonly ANY_UNORDERED_NODE_TYPE: number;
    readonly BOOLEAN_TYPE: number;
    readonly FIRST_ORDERED_NODE_TYPE: number;
    readonly NUMBER_TYPE: number;
    readonly ORDERED_NODE_ITERATOR_TYPE: number;
    readonly ORDERED_NODE_SNAPSHOT_TYPE: number;
    readonly STRING_TYPE: number;
    readonly UNORDERED_NODE_ITERATOR_TYPE: number;
    readonly UNORDERED_NODE_SNAPSHOT_TYPE: number;
};
export default class XPathResult extends XPathResultBaseClass implements IXPathResult {
    get singleNodeValue(): ISuperNode;
    iterateNext(): ISuperNode;
    snapshotItem(index: number): ISuperNode;
}
export {};
