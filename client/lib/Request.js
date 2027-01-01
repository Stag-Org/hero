"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = RequestGenerator;
exports.getRequestIdOrUrl = getRequestIdOrUrl;
const create_1 = require("@stag-org/awaited-dom/impl/create");
const Request_1 = __importDefault(require("@stag-org/awaited-dom/impl/official-klasses/Request"));
const AwaitedPath_1 = __importDefault(require("@stag-org/awaited-dom/base/AwaitedPath"));
const StateMachine_1 = __importDefault(require("@stag-org/awaited-dom/base/StateMachine"));
const { getState, setState } = (0, StateMachine_1.default)();
const { setState: setHeaderState } = (0, StateMachine_1.default)();
function RequestGenerator(coreFrame) {
    return class Request extends Request_1.default {
        get headers() {
            const state = getState(this);
            if (!state.headers) {
                // The getter is synchronous. Header operations share the request's
                // initializer so none can execute against the provisional path.
                const path = state.awaitedPath?.addProperty(this, 'headers') ?? new AwaitedPath_1.default(this, 'headers');
                state.headers = (0, create_1.createHeaders)(path, state.awaitedOptions);
                setHeaderState(state.headers, { remoteInitializerPromise: state.remoteInitializerPromise });
            }
            return state.headers;
        }
        constructor(input, init) {
            super(input, init);
            setState(this, {
                coreFrame,
                awaitedOptions: { coreFrame },
                remoteInitializerPromise: createRemoteInitializer(this, coreFrame, input, init),
            });
        }
    };
}
async function createRemoteInitializer(instance, coreFramePromise, input, init) {
    const requestInput = await getRequestIdOrUrl(input);
    const coreFrame = await coreFramePromise;
    const nodePointer = await coreFrame.createRequest(requestInput, init);
    const awaitedPath = new AwaitedPath_1.default(null).withNodeId(null, nodePointer.id);
    const { headers } = getState(instance);
    if (headers)
        setHeaderState(headers, { awaitedPath: awaitedPath.addProperty(instance, 'headers') });
    setState(instance, {
        nodePointer,
        awaitedPath,
    });
}
async function getRequestIdOrUrl(input) {
    let requestInput;
    if (typeof input === 'string') {
        requestInput = input;
    }
    else {
        // wait for request being cloned if needed
        await getState(input).remoteInitializerPromise;
        const awaitedPath = getState(input).awaitedPath;
        requestInput = awaitedPath.toJSON()[0];
    }
    return requestInput;
}
//# sourceMappingURL=Request.js.map