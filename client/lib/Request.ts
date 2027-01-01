import { createHeaders } from '@stag-org/awaited-dom/impl/create';
import FetchRequest from '@stag-org/awaited-dom/impl/official-klasses/Request';
import AwaitedPath from '@stag-org/awaited-dom/base/AwaitedPath';
import StateMachine from '@stag-org/awaited-dom/base/StateMachine';
import {
  IHeaders,
  IRequestInfo,
  IRequestInit,
} from '@stag-org/awaited-dom/base/interfaces/official';
import { INodePointer } from '@stag-org/js-path';
import CoreFrameEnvironment from './CoreFrameEnvironment';
import IAwaitedOptions from '../interfaces/IAwaitedOptions';

interface IState extends IAwaitedOptions {
  awaitedOptions: IAwaitedOptions;
  awaitedPath: AwaitedPath;
  nodePointer: INodePointer;
  headers?: IHeaders;
}

const { getState, setState } = StateMachine<FetchRequest, IState>();

const { setState: setHeaderState } = StateMachine<
  IHeaders,
  IAwaitedOptions & { awaitedPath: AwaitedPath }
>();

export default function RequestGenerator(coreFrame: Promise<CoreFrameEnvironment>) {
  return class Request extends FetchRequest {
    public override get headers(): IHeaders {
      const state = getState(this);
      if (!state.headers) {
        // The getter is synchronous. Header operations share the request's
        // initializer so none can execute against the provisional path.
        const path =
          state.awaitedPath?.addProperty(this, 'headers') ?? new AwaitedPath(this, 'headers');
        state.headers = createHeaders(path, state.awaitedOptions);
        setHeaderState(state.headers, { remoteInitializerPromise: state.remoteInitializerPromise });
      }
      return state.headers;
    }

    constructor(input: IRequestInfo, init?: IRequestInit) {
      super(input, init);

      setState(this, {
        coreFrame,
        awaitedOptions: { coreFrame },
        remoteInitializerPromise: createRemoteInitializer(this, coreFrame, input, init),
      });
    }
  };
}

async function createRemoteInitializer(
  instance: FetchRequest,
  coreFramePromise: Promise<CoreFrameEnvironment>,
  input: IRequestInfo,
  init?: IRequestInit,
): Promise<void> {
  const requestInput = await getRequestIdOrUrl(input);
  const coreFrame = await coreFramePromise;
  const nodePointer = await coreFrame.createRequest(requestInput, init);
  const awaitedPath = new AwaitedPath(null).withNodeId(null, nodePointer.id);
  const { headers } = getState(instance);
  if (headers)
    setHeaderState(headers, { awaitedPath: awaitedPath.addProperty(instance, 'headers') });
  setState(instance, {
    nodePointer,
    awaitedPath,
  });
}

export async function getRequestIdOrUrl(input: IRequestInfo): Promise<number | string> {
  let requestInput: number | string;
  if (typeof input === 'string') {
    requestInput = input;
  } else {
    // wait for request being cloned if needed
    await getState(input).remoteInitializerPromise;
    const awaitedPath = getState(input).awaitedPath as AwaitedPath;
    requestInput = awaitedPath.toJSON()[0] as number;
  }
  return requestInput;
}
