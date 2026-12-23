import IHttpHeaders from '@stag-org/unblocked-specification/agent/net/IHttpHeaders';
import IResourceRequest from '@stag-org/unblocked-specification/agent/net/IResourceRequest';
import IResourceMeta from '@stag-org/unblocked-specification/agent/net/IResourceMeta';
import CoreTab from './CoreTab';
export default class ResourceRequest {
    #private;
    readonly url?: string;
    readonly timestamp?: Date | null;
    readonly headers?: IHttpHeaders;
    readonly trailers?: IHttpHeaders;
    readonly method?: string;
    /**
     * True when the body was larger than the most Core records (ULX_MITM_MAX_RECORDED_BODY_BYTES): it reached the
     * website, but Core kept none of it, so `postData` resolves to null.
     */
    readonly postDataTooLargeToRecord?: boolean;
    constructor(coreTab: Promise<CoreTab>, request: IResourceRequest, resourceId: number);
    get postData(): Promise<Buffer | null>;
}
export declare function createResourceRequest(coreTab: Promise<CoreTab>, resourceMeta: IResourceMeta): ResourceRequest;
