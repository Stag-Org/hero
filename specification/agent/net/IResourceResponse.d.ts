import IHttpHeaders from './IHttpHeaders';
import IHttpResourceLoadDetails from './IHttpResourceLoadDetails';
export default interface IResourceResponse {
    url?: string;
    timestamp?: number;
    headers: IHttpHeaders;
    trailers?: IHttpHeaders;
    browserServedFromCache?: IHttpResourceLoadDetails['browserServedFromCache'];
    browserLoadFailure?: string;
    browserLoadedTime?: number;
    remoteAddress: string | null;
    statusCode?: number;
    statusMessage?: string;
    bodyBytes?: number;
    /**
     * The body was larger than the most a session records (ULX_MITM_MAX_RECORDED_BODY_BYTES): it reached the browser,
     * but none of it was kept, so the resource has no body.
     */
    bodyTooLargeToRecord?: boolean;
    buffer?: Buffer | null;
}
