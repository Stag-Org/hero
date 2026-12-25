import { IHTMLCollectionBase } from '../../base/interfaces/official';
import { ISuperElement } from '../../base/interfaces/super';
import { IHTMLCollectionBaseProperties } from '../../base/official-klasses/HTMLCollectionBase';
export declare const { getState, setState }: {
    getState: (instance: IHTMLCollectionBase) => IHTMLCollectionBaseProperties;
    setState: (instance: IHTMLCollectionBase, properties: Partial<IHTMLCollectionBaseProperties>) => void;
};
declare const HTMLCollectionBaseBaseClass: {
    new (): {
        [index: number]: ISuperElement;
        get length(): Promise<number>;
        item(index: number): ISuperElement;
        then<TResult1 = IHTMLCollectionBase, TResult2 = never>(onfulfilled?: ((value: IHTMLCollectionBase) => (PromiseLike<TResult1> | TResult1)) | undefined | null, onrejected?: ((reason: any) => (PromiseLike<TResult2> | TResult2)) | undefined | null): Promise<TResult1 | TResult2>;
        [Symbol.iterator](): Iterator<ISuperElement>;
    };
};
export default class HTMLCollectionBase extends HTMLCollectionBaseBaseClass implements IHTMLCollectionBase {
    item(index: number): ISuperElement;
}
export {};
