import { IAbstractRange } from '../../base/interfaces/official';
import { ISuperNode } from '../../base/interfaces/super';
import { IAbstractRangeProperties } from '../../base/official-klasses/AbstractRange';
export declare const { getState, setState }: {
    getState: (instance: IAbstractRange) => IAbstractRangeProperties;
    setState: (instance: IAbstractRange, properties: Partial<IAbstractRangeProperties>) => void;
};
declare const AbstractRangeBaseClass: {
    new (): {
        get collapsed(): Promise<boolean>;
        get endContainer(): ISuperNode;
        get endOffset(): Promise<number>;
        get startContainer(): ISuperNode;
        get startOffset(): Promise<number>;
    };
};
export default class AbstractRange extends AbstractRangeBaseClass implements IAbstractRange {
    get endContainer(): ISuperNode;
    get startContainer(): ISuperNode;
}
export {};
