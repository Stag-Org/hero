import IResourceRequest from './IResourceRequest';
import IResourceResponse from './IResourceResponse';
import IResourceType from './IResourceType';
export default interface IResourceMeta {
    id: number;
    tabId: number;
    frameId: number;
    url: string;
    request: IResourceRequest;
    response?: IResourceResponse;
    type: IResourceType;
    documentUrl: string;
    isRedirect?: boolean;
    /** Set when a network hook blocked the request, eg the ad-blocking filter-list rule that matched. */
    blockedBy?: string;
    receivedAtCommandId?: number;
    seenAtCommandId?: number;
}
