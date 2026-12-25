import { IDOMRectReadOnly } from '../../base/interfaces/official';
import { IDOMRectReadOnlyProperties } from '../../base/official-klasses/DOMRectReadOnly';
export declare const { getState, setState }: {
    getState: (instance: IDOMRectReadOnly) => IDOMRectReadOnlyProperties;
    setState: (instance: IDOMRectReadOnly, properties: Partial<IDOMRectReadOnlyProperties>) => void;
};
declare const DOMRectReadOnlyBaseClass: {
    new (_x?: number, _y?: number, _width?: number, _height?: number): {
        get bottom(): Promise<number>;
        get height(): Promise<number>;
        get left(): Promise<number>;
        get right(): Promise<number>;
        get top(): Promise<number>;
        get width(): Promise<number>;
        get x(): Promise<number>;
        get y(): Promise<number>;
        toJSON(): Promise<any>;
    };
};
export default class DOMRectReadOnly extends DOMRectReadOnlyBaseClass implements IDOMRectReadOnly {
}
export {};
