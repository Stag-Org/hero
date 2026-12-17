import IHttpHeaders from '@stag-org/unblocked-specification/agent/net/IHttpHeaders';
import IResourceResponse from '@stag-org/unblocked-specification/agent/net/IResourceResponse';
import IHttpResourceLoadDetails from '@stag-org/unblocked-specification/agent/net/IHttpResourceLoadDetails';
import IResourceMeta from '@stag-org/unblocked-specification/agent/net/IResourceMeta';
import CoreTab from './CoreTab';
export default class ResourceResponse {
    #private;
    readonly url?: string;
    readonly timestamp?: Date | null;
    readonly headers?: IHttpHeaders;
    readonly trailers?: IHttpHeaders;
    readonly browserServedFromCache?: IHttpResourceLoadDetails['browserServedFromCache'];
    readonly browserLoadFailure?: string;
    readonly browserLoadedTime?: Date | null;
    readonly remoteAddress?: string | null;
    readonly statusCode?: number;
    readonly statusMessage?: string;
    readonly bodyBytes?: number;
    constructor(coreTab: Promise<CoreTab>, response: IResourceResponse | undefined, resourceId: number);
    get buffer(): Promise<Buffer | null>;
    get text(): Promise<string | undefined>;
    get json(): Promise<any>;
}
export declare function createResourceResponse(coreTab: Promise<CoreTab>, resourceMeta: IResourceMeta): ResourceResponse;
