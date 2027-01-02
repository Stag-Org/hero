import { ICSSStyleDeclaration, ICSSRule } from '../../base/interfaces/official';
import { ICSSStyleDeclarationProperties } from '../../base/official-klasses/CSSStyleDeclaration';
export declare const { getState, setState }: {
    getState: (instance: ICSSStyleDeclaration) => ICSSStyleDeclarationProperties;
    setState: (instance: ICSSStyleDeclaration, properties: Partial<ICSSStyleDeclarationProperties>) => void;
};
declare const CSSStyleDeclarationBaseClass: {
    new (): {
        [index: number]: Promise<string>;
        get cssFloat(): Promise<string>;
        get cssText(): Promise<string>;
        get length(): Promise<number>;
        get parentRule(): ICSSRule;
        getPropertyPriority(property: string): Promise<string>;
        getPropertyValue(property: string): Promise<string>;
        item(index: number): Promise<string>;
        removeProperty(property: string): Promise<string>;
        setProperty(property: string, value: string, priority?: string): Promise<void>;
        then<TResult1 = ICSSStyleDeclaration, TResult2 = never>(onfulfilled?: ((value: ICSSStyleDeclaration) => (PromiseLike<TResult1> | TResult1)) | undefined | null, onrejected?: ((reason: any) => (PromiseLike<TResult2> | TResult2)) | undefined | null): Promise<TResult1 | TResult2>;
        [Symbol.iterator](): Iterator<string>;
    };
};
export default class CSSStyleDeclaration extends CSSStyleDeclarationBaseClass implements ICSSStyleDeclaration {
    get parentRule(): ICSSRule;
}
export {};
