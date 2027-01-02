import { ISuperHTMLCollection, ISuperElement } from '../../base/interfaces/super';
import { ISuperHTMLCollectionProperties } from '../../base/super-klasses/SuperHTMLCollection';
export declare const { getState, setState }: {
    getState: (instance: ISuperHTMLCollection) => ISuperHTMLCollectionProperties;
    setState: (instance: ISuperHTMLCollection, properties: Partial<ISuperHTMLCollectionProperties>) => void;
};
declare const SuperHTMLCollectionBaseClass: {
    new (): {
        [index: number]: ISuperElement;
        namedItem(name: string): ISuperElement;
        then<TResult1 = ISuperHTMLCollection, TResult2 = never>(onfulfilled?: ((value: ISuperHTMLCollection) => (PromiseLike<TResult1> | TResult1)) | undefined | null, onrejected?: ((reason: any) => (PromiseLike<TResult2> | TResult2)) | undefined | null): Promise<TResult1 | TResult2>;
        [Symbol.iterator](): Iterator<ISuperElement>;
        readonly length: Promise<number>;
        item(index: number): ISuperElement;
    };
};
export default class SuperHTMLCollection extends SuperHTMLCollectionBaseClass implements ISuperHTMLCollection {
    constructor();
    namedItem(name: string): ISuperElement;
}
export {};
