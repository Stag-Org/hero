import { IDOMRectList, IDOMRect } from '../../base/interfaces/official';
import { IDOMRectListProperties } from '../../base/official-klasses/DOMRectList';
export declare const { getState, setState }: {
    getState: (instance: IDOMRectList) => IDOMRectListProperties;
    setState: (instance: IDOMRectList, properties: Partial<IDOMRectListProperties>) => void;
};
declare const DOMRectListBaseClass: {
    new (): {
        [index: number]: IDOMRect;
        get length(): Promise<number>;
        item(index: number): IDOMRect;
        then<TResult1 = IDOMRectList, TResult2 = never>(onfulfilled?: ((value: IDOMRectList) => (PromiseLike<TResult1> | TResult1)) | undefined | null, onrejected?: ((reason: any) => (PromiseLike<TResult2> | TResult2)) | undefined | null): Promise<TResult1 | TResult2>;
        [Symbol.iterator](): Iterator<IDOMRect>;
    };
};
export default class DOMRectList extends DOMRectListBaseClass implements IDOMRectList {
    item(index: number): IDOMRect;
}
export {};
