import IHttpHeaders from '@stag-org/unblocked-specification/agent/net/IHttpHeaders';
import IResourceRequest from '@stag-org/unblocked-specification/agent/net/IResourceRequest';
import IResourceMeta from '@stag-org/unblocked-specification/agent/net/IResourceMeta';
import CoreTab from './CoreTab';

// the fields are undefined when the resource has no request details
export default class ResourceRequest {
  public readonly url?: string;
  public readonly timestamp?: Date | null;
  public readonly headers?: IHttpHeaders;
  public readonly trailers?: IHttpHeaders;
  public readonly method?: string;
  /**
   * True when the body was larger than the most Core records (ULX_MITM_MAX_RECORDED_BODY_BYTES): it reached the
   * website, but Core kept none of it, so `postData` resolves to null.
   */
  public readonly postDataTooLargeToRecord?: boolean;

  #request: IResourceRequest;
  #resourceId: number;
  #coreTab: Promise<CoreTab>;

  constructor(coreTab: Promise<CoreTab>, request: IResourceRequest, resourceId: number) {
    this.#resourceId = resourceId;
    this.#request = request;
    this.#coreTab = coreTab;
    if (request) {
      this.headers = request.headers;
      this.url = request.url;
      this.timestamp = request.timestamp ? new Date(request.timestamp) : null;
      this.method = request.method;
      this.postDataTooLargeToRecord = request.postDataTooLargeToRecord === true;
    }
  }

  public get postData(): Promise<Buffer | null> {
    if (this.#request?.postData) return Promise.resolve(this.#request.postData);
    const id = this.#resourceId;
    return this.#coreTab.then(x => x.getResourceProperty(id, `request.postData`));
  }
}

export function createResourceRequest(
  coreTab: Promise<CoreTab>,
  resourceMeta: IResourceMeta,
): ResourceRequest {
  return new ResourceRequest(coreTab, resourceMeta.request, resourceMeta.id);
}
