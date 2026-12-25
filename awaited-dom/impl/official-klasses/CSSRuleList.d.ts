import { ICSSRuleList, ICSSRule } from '../../base/interfaces/official';
import { ICSSRuleListProperties } from '../../base/official-klasses/CSSRuleList';
export declare const { getState, setState }: {
    getState: (instance: ICSSRuleList) => ICSSRuleListProperties;
    setState: (instance: ICSSRuleList, properties: Partial<ICSSRuleListProperties>) => void;
};
declare const CSSRuleListBaseClass: {
    new (): {
        [index: number]: ICSSRule;
        get length(): Promise<number>;
        item(index: number): ICSSRule;
        then<TResult1 = ICSSRuleList, TResult2 = never>(onfulfilled?: ((value: ICSSRuleList) => (PromiseLike<TResult1> | TResult1)) | undefined | null, onrejected?: ((reason: any) => (PromiseLike<TResult2> | TResult2)) | undefined | null): Promise<TResult1 | TResult2>;
        [Symbol.iterator](): Iterator<ICSSRule>;
    };
};
export default class CSSRuleList extends CSSRuleListBaseClass implements ICSSRuleList {
    item(index: number): ICSSRule;
}
export {};
