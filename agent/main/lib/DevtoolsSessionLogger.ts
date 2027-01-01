import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';
import EventSubscriber from '@stag-org/commons/lib/EventSubscriber';
import { Protocol } from '@stag-org/unblocked-specification/agent/browser/IDevtoolsSession';
import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import DevtoolsSession from './DevtoolsSession';
import Frame from './Frame';
import BrowserContext from './BrowserContext';
import TargetInfo = Protocol.Target.TargetInfo;

interface IMessageDetails {
  sessionType: IDevtoolsLogEvents['devtools-message']['sessionType'];
  workerTargetId?: string;
  pageTargetId?: string;
  iframeTargetId?: string;
}

export default class DevtoolsSessionLogger extends TypedEventEmitter<IDevtoolsLogEvents> {
  public static defaultTruncateMessageResponses: DevtoolsSessionLogger['truncateMessageResponses'] =
    new Set(['Page.captureScreenshot', 'Network.getResponseBody']);

  public static defaultTruncateParams: DevtoolsSessionLogger['truncateParams'] = new Map([
    ['Fetch.fulfillRequest', [{ maxLength: 50, path: 'body' }]],
    ['Page.screencastFrame', [{ maxLength: 0, path: 'data' }]],
    ['Page.addScriptToEvaluateOnNewDocument', [{ maxLength: 50, path: 'source' }]],
    ['Runtime.bindingCalled', [{ maxLength: 250, path: 'payload' }]],
    ['Runtime.evaluate', [{ maxLength: 250, path: 'expression' }]],
    [
      'Network.requestWillBeSent',
      [
        { maxLength: 100, path: ['request', 'postData'] },
        { maxLength: 0, path: ['request', 'postDataEntries'] },
      ],
    ],
    ['Network.webSocketFrameSent', [{ maxLength: 50, path: ['response', 'payloadData'] }]],
  ]);

  public readonly truncateMessageResponses: Set<string>;
  public readonly truncateParams: Map<string, { maxLength: number; path: string | string[] }[]>;

  private logger: IBoundLog;
  private events = new EventSubscriber();
  private fetchRequestIdToNetworkId = new Map<string, string>();
  private devtoolsSessions = new WeakSet<DevtoolsSession>();
  private requestsToSkip = new Set<string>();
  private browserContextInitiatedMessageIds = new Set<number>();
  private sentMessagesById: {
    [id: number]: {
      method?: string;
      frameId?: string;
      requestId?: string;
    };
  } = {};

  private browserContext?: BrowserContext;

  constructor(browserContext: BrowserContext) {
    super();
    this.browserContext = browserContext;
    this.truncateMessageResponses = DevtoolsSessionLogger.defaultTruncateMessageResponses;
    this.truncateParams = DevtoolsSessionLogger.defaultTruncateParams;
    this.logger = browserContext.logger.createChild(module);
    this.storeEventsWithoutListeners = true;
  }

  public close(): void {
    this.events.close();
    this.browserContextInitiatedMessageIds.clear();
    this.sentMessagesById = {};
    this.browserContext = undefined;
  }

  public subscribeToDevtoolsMessages(
    devtoolsSession: DevtoolsSession,
    details: IMessageDetails,
  ): void {
    if (this.devtoolsSessions.has(devtoolsSession)) return;

    this.devtoolsSessions.add(devtoolsSession);

    this.events.on(
      devtoolsSession.messageEvents,
      'receive',
      this.onEventReceive.bind(this, details),
      true,
    );
    this.events.on(
      devtoolsSession.messageEvents,
      'send',
      this.onEventSend.bind(this, details),
      true,
    );
  }

  private onEventSend(
    details: IMessageDetails,
    event: DevtoolsSession['messageEvents']['EventTypes']['send'],
    initiator: any,
  ): void {
    // if sent from browser, only include when matching context id
    if (details.sessionType === 'browser') {
      // don't include other browser context messages
      if (initiator && initiator instanceof BrowserContext && initiator !== this.browserContext) {
        return;
      }
      this.browserContextInitiatedMessageIds.add(event.id);
    }
    if (initiator && initiator instanceof Frame) {
      this.filterAndSendMessage({ direction: 'send', ...details, ...event, frameId: initiator.id });
      return;
    }
    this.filterAndSendMessage({
      direction: 'send',
      ...details,
      ...event,
    });
  }

  private onEventReceive(
    details: IMessageDetails,
    event: DevtoolsSession['messageEvents']['EventTypes']['receive'],
  ): void {
    if (details.sessionType === 'browser') {
      // see if this was initiated by this browser context
      if ('id' in event && !this.browserContextInitiatedMessageIds.delete(event.id)) return;

      if ('params' in event) {
        const isOtherContext = this.isOtherBrowserContextTarget(event.params.targetInfo);
        if (isOtherContext) return;
      }
    }
    this.filterAndSendMessage({
      direction: 'receive',
      ...details,
      ...event,
    });
  }

  private isOtherBrowserContextTarget(target: TargetInfo): boolean {
    if (!target?.browserContextId) return false;
    return target.browserContextId !== (this.browserContext?.id ?? this.browserContext?.reportedId);
  }

  private filterAndSendMessage(event: IDevtoolsLogEvents['devtools-message']): void {
    const params = event.params;
    let frameId = event.frameId;
    let requestId: string | undefined;
    let pageId = event.pageTargetId;

    // Filter out internal communication to prevent lots of duplicate events and data
    if (event.method === 'Console.messageAdded' && params.message.text.startsWith('hero:')) {
      return;
    }

    if (params) {
      frameId = frameId ?? params.frame?.id ?? params.frameId ?? params.context?.auxData?.frameId;

      // translate Fetch.requestPaused networkId (which is what we use in other parts of the app
      requestId =
        this.fetchRequestIdToNetworkId.get(params.requestId) ??
        params.networkId ??
        params.requestId;
      if (params.networkId) this.fetchRequestIdToNetworkId.set(params.requestId, params.networkId);

      if (!pageId && params.targetInfo && params.targetInfo?.type === 'page') {
        pageId = params.targetInfo.targetId;
        event.pageTargetId = pageId;
      }

      if (!frameId && params.targetInfo && params.targetInfo?.type === 'iframe') {
        frameId = params.targetInfo.targetId;
      }
    }

    if (event.direction === 'send') {
      // every sent command has an id
      if (event.id !== undefined)
        this.sentMessagesById[event.id] = {
          method: event.method,
          frameId,
          requestId,
        };
    } else if (event.id !== undefined) {
      const sentMessage = this.sentMessagesById[event.id];
      delete this.sentMessagesById[event.id];
      if (sentMessage) {
        event.method = sentMessage.method;
        frameId ??= sentMessage.frameId;
        requestId ??= sentMessage.requestId;
      }
    }

    event.frameId = frameId;
    event.requestId = requestId;

    if (requestId && this.requestsToSkip.has(requestId)) return;

    const method = event.method;
    const result = event.result;
    if (result) {
      if (method && this.truncateMessageResponses.has(method)) {
        const key = method === 'Network.getResponseBody' ? 'body' : 'data';
        if (typeof result[key] === 'string') {
          event.result = { ...result, [key]: `[truncated ${result[key].length} chars]` };
        }
      }
    }

    if (params) {
      const truncaters = method ? this.truncateParams.get(method) : undefined;
      if (truncaters) {
        event.params = { ...params };
        for (const truncPath of truncaters) {
          const { maxLength, path } = truncPath;
          const parts = typeof path === 'string' ? [path] : path;
          if (!parts.length) continue;
          const propName = parts[parts.length - 1];
          let eventParent = event.params;
          // Copy only the path being edited. Sibling rules share the copy made so far.
          for (const part of parts.slice(0, -1)) {
            const child = eventParent[part];
            if (!child || typeof child !== 'object') {
              eventParent = undefined;
              break;
            }
            eventParent = eventParent[part] = Array.isArray(child) ? [...child] : { ...child };
          }
          if (!eventParent) continue;
          const value = eventParent[propName];
          if (value && typeof value === 'string' && value.length > maxLength) {
            eventParent[propName] = `${value.substr(0, maxLength)}... [truncated ${
              value.length - maxLength
            } chars]`;
          } else if (value && typeof value !== 'string') {
            eventParent[propName] = 'REMOVED FOR LOGS';
          }
        }
      }
    }
    this.emit('devtools-message', event);

    this.logger.stats(`${event.direction}:${event.method}`, {
      pageId: event.pageTargetId,
      frameId: event.frameId,
      requestId: event.requestId,
      messageId: event.id,
      params: event.params,
      result: event.result,
      error: event.error,
      devtoolsSessionId: event.sessionId,
    });
  }
}

interface IDevtoolsLogEvents {
  'devtools-message': {
    direction: 'send' | 'receive';
    timestamp: Date;
    pageTargetId?: string;
    workerTargetId?: string;
    frameId?: string;
    requestId?: string;
    sessionType: 'page' | 'worker' | 'browser' | 'iframe';
    // unset for the browser session
    sessionId?: string;
    method?: string;
    id?: number;
    params?: any;
    error?: any;
    result?: any;
  };
}
