"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.delegate = void 0;
exports.isAwaitedNode = isAwaitedNode;
exports.getAwaitedState = getAwaitedState;
exports.getAwaitedPathAsMethodArg = getAwaitedPathAsMethodArg;
exports.createInstanceWithNodePointer = createInstanceWithNodePointer;
exports.convertJsPathArgs = convertJsPathArgs;
exports.execJsPath = execJsPath;
exports.cleanResult = cleanResult;
const AwaitedHandler_1 = __importStar(require("@stag-org/awaited-dom/base/AwaitedHandler"));
const AwaitedPath_1 = __importDefault(require("@stag-org/awaited-dom/base/AwaitedPath"));
const IJsPathFunctions_1 = require("@stag-org/unblocked-specification/agent/browser/IJsPathFunctions");
const StateMachine_1 = __importDefault(require("@stag-org/awaited-dom/base/StateMachine"));
const NodeFactory_1 = __importDefault(require("@stag-org/awaited-dom/base/NodeFactory"));
exports.delegate = {
    getProperty,
    setProperty,
    construct,
    runMethod,
    runStatic,
    createNodePointer,
    getValueOrNodePointer,
};
const storageSymbol = Symbol.for('@ulixee/InternalAwaitedState');
function isAwaitedNode(node) {
    return !!node && !!node[storageSymbol];
}
// Sets up AwaitedHandler initializer hooks. See Noderdom/AwaitedDOM
AwaitedHandler_1.default.delegate = exports.delegate;
AwaitedHandler_1.default.setStorageSymbol(storageSymbol);
async function getProperty(stateHandler, instance, name) {
    if (stateHandler.className === 'Location')
        return runLocation(stateHandler, instance, name);
    const { awaitedPath, coreFrame, awaitedOptions } = await getAwaitedState(stateHandler, instance);
    const finalPath = awaitedPath.addProperty(instance, name);
    const result = await execJsPath(coreFrame, awaitedOptions, finalPath.toJSON());
    return cleanResult(stateHandler, instance, result, new Error().stack ?? '');
}
// Assignment expressions cannot return a promise. Location wrappers created by
// successive document lookups share the frame promise, not their local state.
const locationOperations = new WeakMap();
function runLocation(stateHandler, instance, step, isWrite = false) {
    const key = stateHandler.getState(instance).awaitedOptions.coreFrame;
    const previous = locationOperations.get(key) ?? Promise.resolve();
    const pending = previous.then(async () => {
        const { awaitedPath, coreFrame, awaitedOptions } = await getAwaitedState(stateHandler, instance);
        const path = [...awaitedPath.toJSON(), step];
        const result = await execJsPath(coreFrame, awaitedOptions, path);
        return cleanResult(stateHandler, instance, result, new Error().stack ?? '');
    });
    // Read and method errors go directly to their caller. A setter has no
    // promise to await, so surface a failed write on the next Location operation.
    const tail = isWrite ? pending : pending.catch(() => undefined);
    locationOperations.set(key, tail);
    void tail.then(() => {
        if (locationOperations.get(key) === tail)
            locationOperations.delete(key);
    }, () => undefined);
    return pending;
}
function setProperty(stateHandler, instance, name, value) {
    if (stateHandler.className === 'Location') {
        void runLocation(stateHandler, instance, ['__setLocationProperty__', name, String(value)], true);
        return;
    }
    stateHandler.setState(instance, { [name]: value });
}
async function runMethod(stateHandler, instance, name, args) {
    if (stateHandler.className === 'Location')
        return runLocation(stateHandler, instance, [name, ...args]);
    const { awaitedPath, coreFrame, awaitedOptions } = await getAwaitedState(stateHandler, instance);
    while (args.length && args[args.length - 1] === undefined)
        args.pop();
    const finalPath = awaitedPath.addMethod(instance, name, ...args);
    const assigned = name === 'assignedElements' || name === 'assignedNodes';
    // These Web IDL objects expose methods and prototype getters. Preserve the
    // result of this invocation, including the individual rectangles of a list.
    const wrapResult = name === 'getBoundingClientRect' ||
        name === 'getClientRects' ||
        name === 'slice' ||
        name === 'convertToBlob';
    const path = assigned || wrapResult ? finalPath.addMethod(instance, IJsPathFunctions_1.getNodePointerFnName) : finalPath;
    const result = await execJsPath(coreFrame, awaitedOptions, path.toJSON());
    if (result?.nodePointer && !result.pathError) {
        if (assigned) {
            return (result.nodePointer.iterableItems ?? []).map(node => createInstanceWithNodePointer(stateHandler, finalPath, awaitedOptions, node));
        }
        if (wrapResult || (result.value == null && !result.nodePointer.iterableItems)) {
            return createInstanceWithNodePointer(stateHandler, finalPath, awaitedOptions, result.nodePointer);
        }
    }
    return cleanResult(stateHandler, instance, result, new Error().stack ?? '');
}
async function createNodePointer(stateHandler, instance) {
    const { awaitedPath, coreFrame, awaitedOptions } = await getAwaitedState(stateHandler, instance);
    const finalPath = awaitedPath.addMethod(instance, IJsPathFunctions_1.getNodePointerFnName);
    const result = await execJsPath(coreFrame, awaitedOptions, finalPath.toJSON());
    return result?.nodePointer ?? undefined;
}
// one round trip that returns the value, or the node pointer when the path ends at a node or collection
async function getValueOrNodePointer(stateHandler, instance) {
    const { awaitedPath, coreFrame, awaitedOptions } = await getAwaitedState(stateHandler, instance);
    const finalPath = awaitedPath.addMethod(instance, IJsPathFunctions_1.getNodePointerFnName);
    const result = await execJsPath(coreFrame, awaitedOptions, finalPath.toJSON());
    const value = cleanResult(stateHandler, instance, result, new Error().stack ?? '');
    return { value, nodePointer: result?.nodePointer ?? undefined };
}
function runStatic(stateHandler, _klass, name) {
    throw new AwaitedHandler_1.NotImplementedError(`${stateHandler.className}.${name} static method not implemented`);
}
function construct(self) {
    throw new AwaitedHandler_1.NotImplementedError(`${self.className} constructor not implemented`);
}
async function getAwaitedState(stateHandler, instance) {
    const state = stateHandler.getState(instance);
    await awaitRemoteInitializer(state);
    const awaitedPath = state.awaitedPath;
    const awaitedOptions = state.awaitedOptions;
    const awaitedCoreFrame = await awaitedOptions.coreFrame;
    return { awaitedPath, coreFrame: awaitedCoreFrame, awaitedOptions };
}
// the nested paths created here: no other object is sent as one
// Keep ownership off the wire. A lazy method path can be reused after its
// arguments have already been converted to nested paths.
const jsPathArgs = new WeakMap();
function getAwaitedPathAsMethodArg(awaitedPath, owner) {
    const arg = { $$jsPath: awaitedPath.toJSON() };
    convertJsPathArgs(arg.$$jsPath);
    jsPathArgs.set(arg, owner);
    return arg;
}
function createInstanceWithNodePointer(stateHandler, awaitedPath, awaitedOptions, nodePointer) {
    const createNewInstance = NodeFactory_1.default.instanceCreatorsByName[`create${nodePointer.type}`] ??
        NodeFactory_1.default.instanceCreatorsByName.createSuperNode;
    const newPath = awaitedPath.withNodeId(awaitedPath.parent, nodePointer.id);
    const element = createNewInstance(newPath, awaitedOptions);
    stateHandler.setState(element, {
        nodePointer,
    });
    NodeFactory_1.default.deferThen(element, stateHandler.getState(element));
    return element;
}
const { getState: getAwaitedPathState } = (0, StateMachine_1.default)();
function convertJsPathArgs(path) {
    for (const part of path) {
        // if part is method call, see if any params need to be remotely initialized first
        if (!Array.isArray(part))
            continue;
        for (let i = 0; i < part.length; i += 1) {
            const param = part[i];
            if (typeof param === 'object') {
                if (Array.isArray(param)) {
                    convertJsPathArgs(param);
                }
                else {
                    const { awaitedPath, awaitedOptions } = getAwaitedPathState(param);
                    if (awaitedPath) {
                        part[i] = getAwaitedPathAsMethodArg(awaitedPath, awaitedOptions?.coreFrame);
                    }
                    else if (param && '$$jsPath' in param && !jsPathArgs.has(param)) {
                        throw new TypeError("A method argument can't have a $$jsPath property: Hero uses it to send a node as a nested path.");
                    }
                }
            }
        }
    }
}
function collectArgumentFrames(path, frames) {
    for (const step of path) {
        if (!Array.isArray(step))
            continue;
        for (const arg of step) {
            if (Array.isArray(arg))
                collectArgumentFrames(arg, frames);
            else if (arg && typeof arg === 'object' && jsPathArgs.has(arg)) {
                const owner = jsPathArgs.get(arg);
                if (owner)
                    frames.add(owner);
                collectArgumentFrames(arg.$$jsPath, frames);
            }
        }
    }
}
// A lazy path and all its descendants share the same method step by identity.
// Two calls with identical arguments produce distinct steps and distinct effects.
const savedCalls = new WeakMap();
function hasStatefulSteps(path) {
    return path.some(step => Array.isArray(step) &&
        (step[0] === 'iterateNext' ||
            step[0] === 'insertCell' ||
            step.some(arg => jsPathArgs.has(arg) && hasStatefulSteps(arg.$$jsPath))));
}
async function resolveStatefulSteps(frame, path) {
    const resolved = [];
    for (const step of path) {
        if (!Array.isArray(step)) {
            resolved.push(step);
            continue;
        }
        const [name, ...args] = step;
        for (let i = 0; i < args.length; i += 1) {
            const arg = args[i];
            if (!arg || !jsPathArgs.has(arg) || !hasStatefulSteps(arg.$$jsPath))
                continue;
            const nested = await resolveStatefulSteps(frame, arg.$$jsPath);
            args[i] = nested ? getAwaitedPathAsMethodArg(new AwaitedPath_1.default(null, ...nested)) : null;
        }
        if (name !== 'iterateNext' && name !== 'insertCell') {
            resolved.push([name, ...args]);
            continue;
        }
        let call = savedCalls.get(step);
        if (!call) {
            while (args.length && args[args.length - 1] === undefined)
                args.pop();
            call = frame.execJsPath([...resolved, [name, ...args], [IJsPathFunctions_1.getNodePointerFnName]]);
            savedCalls.set(step, call);
        }
        const result = await call;
        if (result.pathError)
            throw new Error(result.pathError.error);
        if (!result.nodePointer)
            return null;
        resolved.splice(0, resolved.length, result.nodePointer.id);
    }
    return resolved;
}
async function execJsPath(coreFrame, awaitedOptions, path) {
    convertJsPathArgs(path);
    const owners = new Set();
    collectArgumentFrames(path, owners);
    owners.delete(awaitedOptions.coreFrame);
    if (owners.size && (await Promise.all(owners)).some(owner => owner !== coreFrame)) {
        throw new TypeError('A DOM method cannot use a node from another frame.');
    }
    if (hasStatefulSteps(path)) {
        const resolved = await resolveStatefulSteps(coreFrame, path);
        if (!resolved)
            return { value: null, nodePointer: null };
        path = resolved;
    }
    return await coreFrame.execJsPath(path);
}
function cleanResult(stateHandler, instance, result, startStack) {
    // awaited-dom resolves a missing result as null, whatever DOM type T is declared as
    if (!result)
        return null;
    if (result.nodePointer) {
        stateHandler.setState(instance, {
            nodePointer: result.nodePointer,
        });
    }
    if (result?.pathError) {
        const error = new Error(result.pathError.error);
        error.name = 'InjectedScriptError';
        error.pathState = result.pathError.pathState;
        error.stack = startStack.replace('Error:', '').trim();
        throw error;
    }
    return result.value;
}
async function awaitRemoteInitializer(state) {
    if (state?.remoteInitializerPromise) {
        await state.remoteInitializerPromise;
    }
}
//# sourceMappingURL=SetupAwaitedHandler.js.map