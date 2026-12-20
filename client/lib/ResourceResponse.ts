import IHttpHeaders from '@stag-org/unblocked-specification/agent/net/IHttpHeaders';
import IResourceResponse from '@stag-org/unblocked-specification/agent/net/IResourceResponse';
import IHttpResourceLoadDetails from '@stag-org/unblocked-specification/agent/net/IHttpResourceLoadDetails';
import IResourceMeta from '@stag-org/unblocked-specification/agent/net/IResourceMeta';
import CoreTab from './CoreTab';

// the fields are undefined (or null) when the resource got no response
export default class ResourceResponse {
  public readonly url?: string;
  public readonly timestamp?: Date | null;
  public readonly headers?: IHttpHeaders;
  public readonly trailers?: IHttpHeaders;
  public readonly browserServedFromCache?: IHttpResourceLoadDetails['browserServedFromCache'];
  public readonly browserLoadFailure?: string;
  public readonly browserLoadedTime?: Date | null;
  public readonly remoteAddress?: string | null;
  public readonly statusCode?: number;
  public readonly statusMessage?: string;
  public readonly bodyBytes?: number;
  /**
   * True when the body was larger than the most Core records (ULX_MITM_MAX_RECORDED_BODY_BYTES): it reached the
   * browser, but Core kept none of it, so `buffer` resolves to null.
   */
  public readonly bodyTooLargeToRecord?: boolean;

  #coreTab: Promise<CoreTab>;
  #resourceId: number;
  #response?: IResourceResponse;

  constructor(
    coreTab: Promise<CoreTab>,
    response: IResourceResponse | undefined,
    resourceId: number,
  ) {
    this.#coreTab = coreTab;
    this.#response = response;
    this.#resourceId = resourceId;
    if (response) {
      this.url = response.url;
      this.timestamp = response.timestamp ? new Date(response.timestamp) : null;
      this.headers = response.headers;
      this.trailers = response.trailers;
      this.browserServedFromCache = response.browserServedFromCache;
      this.browserLoadedTime = response.browserLoadedTime
        ? new Date(response.browserLoadedTime)
        : null;
      this.browserLoadFailure = response.browserLoadFailure;
      this.statusCode = response.statusCode;
      this.statusMessage = response.statusMessage;
      this.remoteAddress = response.remoteAddress;
      this.bodyBytes = response.bodyBytes;
      this.bodyTooLargeToRecord = response.bodyTooLargeToRecord === true;
    }
  }

  public get buffer(): Promise<Buffer | null> {
    if (this.#response?.buffer) return Promise.resolve(this.#response.buffer);
    const id = this.#resourceId;
    return this.#coreTab.then(x => x.getResourceProperty(id, `response.buffer`));
  }

  public get text(): Promise<string | undefined> {
    return this.buffer.then(x => x?.toString());
  }

  public get json(): Promise<any> {
    // JSON.parse throws for a missing body, as before
    return this.text.then(text => JSON.parse(text ?? ''));
  }
}

export function createResourceResponse(
  coreTab: Promise<CoreTab>,
  resourceMeta: IResourceMeta,
): ResourceResponse {
  return new ResourceResponse(coreTab, resourceMeta.response, resourceMeta.id);
}
