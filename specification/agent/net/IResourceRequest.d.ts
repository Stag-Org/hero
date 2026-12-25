import IHttpHeaders from './IHttpHeaders';
export default interface IResourceRequest {
    url: string;
    timestamp: number;
    headers: IHttpHeaders;
    trailers?: IHttpHeaders;
    method: string;
    postData?: Buffer | null;
    /**
     * The body was larger than the most a session records (ULX_MITM_MAX_RECORDED_BODY_BYTES): it reached the website,
     * but none of it was kept, so the resource has no postData.
     */
    postDataTooLargeToRecord?: boolean;
}
