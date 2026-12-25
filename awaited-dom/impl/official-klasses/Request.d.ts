import { IRequest, IRequestInfo, IRequestInit, IHeaders } from '../../base/interfaces/official';
import { IRequestProperties } from '../../base/official-klasses/Request';
export declare const { getState, setState }: {
    getState: (instance: IRequest) => IRequestProperties;
    setState: (instance: IRequest, properties: Partial<IRequestProperties>) => void;
};
declare const RequestBaseClass: {
    new (_input: IRequestInfo, _init?: IRequestInit): {
        get cache(): Promise<import("../../base/interfaces/official").IRequestCache>;
        get credentials(): Promise<import("../../base/interfaces/official").IRequestCredentials>;
        get destination(): Promise<import("../../base/interfaces/official").IRequestDestination>;
        get headers(): IHeaders;
        get integrity(): Promise<string>;
        get isHistoryNavigation(): Promise<boolean>;
        get isReloadNavigation(): Promise<boolean>;
        get keepalive(): Promise<boolean>;
        get method(): Promise<string>;
        get mode(): Promise<import("../../base/interfaces/official").IRequestMode>;
        get redirect(): Promise<import("../../base/interfaces/official").IRequestRedirect>;
        get referrer(): Promise<string>;
        get referrerPolicy(): Promise<import("../../base/interfaces/official").IReferrerPolicy>;
        get url(): Promise<string>;
        readonly bodyUsed: Promise<boolean>;
        arrayBuffer(): Promise<ArrayBuffer>;
        json(): Promise<any>;
        text(): Promise<string>;
    };
};
export default class Request extends RequestBaseClass implements IRequest {
    constructor(_input: IRequestInfo, _init?: IRequestInit);
    get headers(): IHeaders;
}
export {};
