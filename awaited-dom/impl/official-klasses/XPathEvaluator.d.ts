import { IXPathEvaluator } from '../../base/interfaces/official';
import { IXPathEvaluatorProperties } from '../../base/official-klasses/XPathEvaluator';
export declare const { getState, setState }: {
    getState: (instance: IXPathEvaluator) => IXPathEvaluatorProperties;
    setState: (instance: IXPathEvaluator, properties: Partial<IXPathEvaluatorProperties>) => void;
};
declare const XPathEvaluatorBaseClass: {
    new (): {
        createExpression(expression: string, resolver?: import("../../base/interfaces/official").IXPathNSResolver | null): import("../../base/interfaces/official").IXPathExpression;
        evaluate(expression: string, contextNode: import("../../base/interfaces/isolate").INodeIsolate, resolver?: import("../../base/interfaces/official").IXPathNSResolver | null, type?: number, result?: import("../../base/interfaces/official").IXPathResult | null): import("../../base/interfaces/official").IXPathResult;
    };
};
export default class XPathEvaluator extends XPathEvaluatorBaseClass implements IXPathEvaluator {
    constructor();
}
export {};
