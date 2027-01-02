"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const eventUtils_1 = require("@stag-org/commons/lib/eventUtils");
const EventSubscriber_1 = __importDefault(require("@stag-org/commons/lib/EventSubscriber"));
const Frame_1 = __importDefault(require("./Frame"));
const BrowserContext_1 = __importDefault(require("./BrowserContext"));
class DevtoolsSessionLogger extends eventUtils_1.TypedEventEmitter {
    constructor(browserContext) {
        super();
        this.events = new EventSubscriber_1.default();
        this.fetchRequestIdToNetworkId = new Map();
        this.devtoolsSessions = new WeakSet();
        this.requestsToSkip = new Set();
        this.browserContextInitiatedMessageIds = new Set();
        this.sentMessagesById = {};
        this.browserContext = browserContext;
        this.truncateMessageResponses = DevtoolsSessionLogger.defaultTruncateMessageResponses;
        this.truncateParams = DevtoolsSessionLogger.defaultTruncateParams;
        this.logger = browserContext.logger.createChild(module);
        this.storeEventsWithoutListeners = true;
    }
    close() {
        this.events.close();
        this.browserContextInitiatedMessageIds.clear();
        this.sentMessagesById = {};
        this.browserContext = undefined;
    }
    subscribeToDevtoolsMessages(devtoolsSession, details) {
        if (this.devtoolsSessions.has(devtoolsSession))
            return;
        this.devtoolsSessions.add(devtoolsSession);
        this.events.on(devtoolsSession.messageEvents, 'receive', this.onEventReceive.bind(this, details), true);
        this.events.on(devtoolsSession.messageEvents, 'send', this.onEventSend.bind(this, details), true);
    }
    onEventSend(details, event, initiator) {
        // if sent from browser, only include when matching context id
        if (details.sessionType === 'browser') {
            // don't include other browser context messages
            if (initiator && initiator instanceof BrowserContext_1.default && initiator !== this.browserContext) {
                return;
            }
            this.browserContextInitiatedMessageIds.add(event.id);
        }
        if (initiator && initiator instanceof Frame_1.default) {
            this.filterAndSendMessage({ direction: 'send', ...details, ...event, frameId: initiator.id });
            return;
        }
        this.filterAndSendMessage({
            direction: 'send',
            ...details,
            ...event,
        });
    }
    onEventReceive(details, event) {
        if (details.sessionType === 'browser') {
            // see if this was initiated by this browser context
            if ('id' in event && !this.browserContextInitiatedMessageIds.delete(event.id))
                return;
            if ('params' in event) {
                const isOtherContext = this.isOtherBrowserContextTarget(event.params.targetInfo);
                if (isOtherContext)
                    return;
            }
        }
        this.filterAndSendMessage({
            direction: 'receive',
            ...details,
            ...event,
        });
    }
    isOtherBrowserContextTarget(target) {
        if (!target?.browserContextId)
            return false;
        return target.browserContextId !== (this.browserContext?.id ?? this.browserContext?.reportedId);
    }
    filterAndSendMessage(event) {
        const params = event.params;
        let frameId = event.frameId;
        let requestId;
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
            if (params.networkId)
                this.fetchRequestIdToNetworkId.set(params.requestId, params.networkId);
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
        }
        else if (event.id !== undefined) {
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
        if (requestId && this.requestsToSkip.has(requestId))
            return;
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
                    if (!parts.length)
                        continue;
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
                    if (!eventParent)
                        continue;
                    const value = eventParent[propName];
                    if (value && typeof value === 'string' && value.length > maxLength) {
                        eventParent[propName] = `${value.substr(0, maxLength)}... [truncated ${value.length - maxLength} chars]`;
                    }
                    else if (value && typeof value !== 'string') {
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
DevtoolsSessionLogger.defaultTruncateMessageResponses = new Set(['Page.captureScreenshot', 'Network.getResponseBody']);
DevtoolsSessionLogger.defaultTruncateParams = new Map([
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
exports.default = DevtoolsSessionLogger;
//# sourceMappingURL=DevtoolsSessionLogger.js.map