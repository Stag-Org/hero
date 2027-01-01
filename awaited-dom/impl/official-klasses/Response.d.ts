import { IResponse, IBodyInit, IResponseInit, IHeaders } from '../../base/interfaces/official';
import { IResponseProperties } from '../../base/official-klasses/Response';
export declare const { getState, setState }: {
    getState: (instance: IResponse) => IResponseProperties;
    setState: (instance: IResponse, properties: Partial<IResponseProperties>) => void;
};
declare const ResponseBaseClass: {
    new (_body?: IBodyInit | null, _init?: IResponseInit): {
        get headers(): IHeaders;
        get ok(): Promise<boolean>;
        get redirected(): Promise<boolean>;
        get status(): Promise<number>;
        get statusText(): Promise<string>;
        get type(): Promise<import("../../base/interfaces/official").IResponseType>;
        get url(): Promise<string>;
        readonly bodyUsed: Promise<boolean>;
        arrayBuffer(): Promise<ArrayBuffer>;
        json(): Promise<any>;
        text(): Promise<string>;
    };
};
export default class Response extends ResponseBaseClass implements IResponse {
    constructor(_body?: IBodyInit | null, _init?: IResponseInit);
    get headers(): IHeaders;
}
export {};
