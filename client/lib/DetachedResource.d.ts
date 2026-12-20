import IDetachedResource from '@stag-org/hero-interfaces/IDetachedResource';
import IResourceType from '@stag-org/unblocked-specification/agent/net/IResourceType';
import IWebsocketMessage from '@stag-org/hero-interfaces/IWebsocketMessage';
import IDetachedResourceDetails from '../interfaces/IDetachedResourceDetails';
export default class DetachedResource implements IDetachedResourceDetails {
    #private;
    documentUrl: string;
    frameId: number;
    id: number;
    isRedirect?: boolean;
    blockedBy?: string;
    receivedAtCommandId?: number;
    seenAtCommandId?: number;
    tabId: number;
    type: IResourceType;
    url: string;
    messages?: IWebsocketMessage[];
    get buffer(): Buffer | null | undefined;
    get json(): any;
    get text(): string | undefined;
    readonly request: IDetachedResourceDetails['request'];
    readonly response: IDetachedResourceDetails['response'];
    constructor(detachedResource: IDetachedResource);
}
