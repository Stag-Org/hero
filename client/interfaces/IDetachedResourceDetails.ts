import IResourceMeta from '@stag-org/unblocked-specification/agent/net/IResourceMeta';
import IResourceResponse from '@stag-org/unblocked-specification/agent/net/IResourceResponse';
import IWebsocketMessage from '@stag-org/hero-interfaces/IWebsocketMessage';

export default interface IDetachedResourceDetails
  extends Omit<IResourceMeta, 'response'>,
    IResponseBody {
  // an empty object when the resource got no response
  response: Partial<IResourceResponse> & IResponseBody;
  messages?: IWebsocketMessage[];
}

interface IResponseBody {
  text: string | undefined;
  json: any;
}
