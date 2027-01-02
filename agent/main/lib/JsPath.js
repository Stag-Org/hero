"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.JsPath = void 0;
const TypeSerializer_1 = __importDefault(require("@stag-org/commons/lib/TypeSerializer"));
const IInteractions_1 = require("@stag-org/unblocked-specification/agent/interact/IInteractions");
const IJsPathFunctions_1 = require("@stag-org/unblocked-specification/agent/browser/IJsPathFunctions");
const Location_1 = require("@stag-org/unblocked-specification/agent/browser/Location");
const InjectedScriptError_1 = __importDefault(require("../errors/InjectedScriptError"));
const InjectedScripts_1 = __importDefault(require("./InjectedScripts"));
class JsPath {
    constructor(frame, logger) {
        this.clientRectByNodePointerId = new Map();
        this.nodeIdRedirectToNewNodeId = {};
        this.nodeIdToJsPathSource = new Map();
        this.frame = frame;
        this.logger = logger.createChild(module);
    }
    resetDocument() {
        this.clientRectByNodePointerId.clear();
        this.nodeIdToJsPathSource.clear();
        for (const key of Object.keys(this.nodeIdRedirectToNewNodeId))
            delete this.nodeIdRedirectToNewNodeId[Number(key)];
    }
    getLastClientRect(nodeId) {
        return this.clientRectByNodePointerId.get(nodeId);
    }
    getClientRect(jsPath, includeNodeVisibility) {
        const fnCall = this.getJsPathMethod(jsPath);
        if (fnCall !== IJsPathFunctions_1.getClientRectFnName) {
            jsPath = [...jsPath, [IJsPathFunctions_1.getClientRectFnName, includeNodeVisibility]];
        }
        return this.exec(jsPath);
    }
    async exec(jsPath, timeoutMs) {
        await this.frame.navigationsObserver.waitForLoad(Location_1.LoadStatus.JavascriptReady, {
            timeoutMs: timeoutMs ?? 30e3,
            doNotIncrementMarker: true,
        });
        const containerOffset = await this.frame.getContainerOffset();
        return this.runJsPath(`exec`, jsPath, containerOffset);
    }
    async reloadJsPath(jsPath, containerOffset) {
        if (typeof jsPath[0] === 'number' && !(0, IInteractions_1.isMousePositionXY)(jsPath.slice(0, 2))) {
            const paths = this.getJsPathHistoryForNode(jsPath[0]);
            for (const path of paths) {
                const result = await this.getNodePointer(path.jsPath, containerOffset);
                const nodeId = result.nodePointer?.id;
                if (nodeId === path.nodeId) {
                    delete this.nodeIdRedirectToNewNodeId[path.nodeId];
                }
                else if (nodeId) {
                    this.logger.info('JsPath.nodeRedirectFound', {
                        sourceNodeId: path.nodeId,
                        newNodeId: nodeId,
                        jsPath: path.jsPath,
                    });
                    this.nodeIdRedirectToNewNodeId[path.nodeId] = nodeId;
                }
            }
        }
        return this.getNodePointer(jsPath, containerOffset);
    }
    getNodePointerId(jsPath) {
        const fnCall = this.getJsPathMethod(jsPath);
        if (fnCall !== IJsPathFunctions_1.getNodeIdFnName && fnCall !== IJsPathFunctions_1.getNodeIdFnName) {
            jsPath = [...jsPath, [IJsPathFunctions_1.getNodeIdFnName]];
        }
        return this.runJsPath(`exec`, jsPath).then(x => x.value);
    }
    async getNodePointer(jsPath, containerOffset) {
        const fnCall = this.getJsPathMethod(jsPath);
        if (fnCall !== IJsPathFunctions_1.getClientRectFnName && fnCall !== IJsPathFunctions_1.getNodePointerFnName) {
            jsPath = [...jsPath, [IJsPathFunctions_1.getNodePointerFnName]];
        }
        return this.runJsPath(`exec`, jsPath, containerOffset ?? (await this.frame.getContainerOffset()));
    }
    async getNodeVisibility(jsPath) {
        const fnCall = this.getJsPathMethod(jsPath);
        if (fnCall !== IJsPathFunctions_1.getComputedVisibilityFnName) {
            jsPath = [...jsPath, [IJsPathFunctions_1.getComputedVisibilityFnName]];
        }
        return this.runJsPath(`exec`, jsPath, await this.frame.getContainerOffset()).then(x => x.value);
    }
    simulateOptionClick(jsPath) {
        return this.runJsPath(`simulateOptionClick`, jsPath);
    }
    getSourceJsPath(nodePointer) {
        const path = [];
        const history = this.getJsPathHistoryForNode(nodePointer.id);
        for (const entry of history) {
            const jsPath = entry.jsPath;
            if (typeof jsPath[0] === 'number') {
                path.push(...jsPath.slice(1));
            }
            else {
                path.push(...jsPath);
            }
        }
        return path;
    }
    replaceRedirectedJsPathNodePointer(jsPath) {
        if (typeof jsPath[0] === 'number') {
            let id = jsPath[0];
            // redirects can form a cycle, so follow each one once and stop at the last node not yet visited
            const visitedIds = new Set([id]);
            while (id) {
                const nextId = this.nodeIdRedirectToNewNodeId[id];
                if (nextId === undefined || visitedIds.has(nextId))
                    break;
                visitedIds.add(nextId);
                id = nextId;
            }
            jsPath[0] = id;
        }
        for (let i = 0; i < jsPath.length; i += 1) {
            const step = jsPath[i];
            if (!Array.isArray(step))
                continue;
            const [method, ...args] = step;
            jsPath[i] = [
                method,
                ...args.map(arg => {
                    if (!Array.isArray(arg?.$$jsPath))
                        return arg;
                    const nested = [...arg.$$jsPath];
                    this.replaceRedirectedJsPathNodePointer(nested);
                    return { ...arg, $$jsPath: nested };
                }),
            ];
        }
    }
    async runJsPath(fnName, jsPath, ...args) {
        // Keep the source path available for a later reload if the original node returns.
        jsPath = [...jsPath];
        this.replaceRedirectedJsPathNodePointer(jsPath);
        let result = await this.runInjectedScriptFn(`${InjectedScripts_1.default.JsPath}.${fnName}`, jsPath, ...args);
        // A closed shadow root reads as null until the agent hands it to the isolated world (#40). Each pass registers
        // the roots the path ran into, so nested closed roots take one pass per level.
        for (let pass = 0; pass < 10 && this.mayNeedClosedShadowRoot(jsPath, result); pass += 1) {
            const registered = await this.frame.page.framesManager.shadowRoots.checkHosts(this.frame);
            if (!registered)
                break;
            result = await this.runInjectedScriptFn(`${InjectedScripts_1.default.JsPath}.${fnName}`, jsPath, ...args);
        }
        if (result.pathError) {
            throw new InjectedScriptError_1.default(result.pathError.error, result.pathError.pathState);
        }
        else if (result?.isValueSerialized === true) {
            result.isValueSerialized = undefined;
            result.value = TypeSerializer_1.default.revive(result.value, 'BROWSER');
        }
        if (fnName === 'exec' || fnName === 'waitForElement') {
            this.recordExecResult(jsPath, result);
        }
        return result;
    }
    mayNeedClosedShadowRoot(jsPath, result) {
        if (!this.frame.page.installJsPathIntoIsolatedContext)
            return false;
        // A nested argument can fail before the outer method is invoked.
        if (!result?.pathError && !jsPath.some(step => step === 'shadowRoot'))
            return false;
        return (result?.missingShadowRoot === true &&
            (!!result.pathError || (result.value == null && !result.nodePointer)));
    }
    async runInjectedScriptFn(fnName, ...args) {
        const serializedFn = `${fnName}(${args
            .map(x => {
            if (x === undefined)
                return 'undefined';
            return JSON.stringify(x);
        })
            .join(', ')})`;
        const result = await this.frame.evaluate(serializedFn, {
            isolateFromWebPageEnvironment: this.frame.page.installJsPathIntoIsolatedContext,
        });
        if (result?.error) {
            this.logger.error(fnName, { result });
            throw new InjectedScriptError_1.default(result.error);
        }
        else {
            return result;
        }
    }
    getJsPathHistoryForNode(nodeId) {
        const paths = [];
        let currentNodeId = nodeId;
        const visited = new Set();
        while (currentNodeId && !visited.has(currentNodeId)) {
            visited.add(currentNodeId);
            const sourcePath = this.nodeIdToJsPathSource.get(currentNodeId);
            if (!sourcePath)
                break;
            paths.unshift({ nodeId: currentNodeId, jsPath: sourcePath.jsPath });
            currentNodeId = sourcePath.parentNodeId;
        }
        return paths;
    }
    recordExecResult(jsPath, result) {
        if (!result.nodePointer)
            return;
        // try to record last known position
        const method = this.getJsPathMethod(jsPath);
        const { id, iterableItems, iterableIsNodePointers } = result.nodePointer;
        const parentNodeId = typeof jsPath[0] === 'number' ? jsPath[0] : undefined;
        if (method === IJsPathFunctions_1.getClientRectFnName) {
            this.clientRectByNodePointerId.set(result.nodePointer.id, result.value);
        }
        else if (method === IJsPathFunctions_1.getComputedVisibilityFnName) {
            const clientRect = result.value.boundingClientRect;
            if (clientRect)
                this.clientRectByNodePointerId.set(result.nodePointer.id, clientRect);
        }
        const cleanJsPath = [...jsPath];
        if (method && method.startsWith('__'))
            cleanJsPath.pop();
        const queryIndex = this.nodeIdToJsPathSource.get(id);
        if (!queryIndex && parentNodeId !== id) {
            this.nodeIdToJsPathSource.set(id, {
                isFromIterable: false,
                parentNodeId,
                jsPath: cleanJsPath,
            });
        }
        const indices = result.nodePointer.iterableNodePointerIndices;
        if ((iterableIsNodePointers || indices) && iterableItems) {
            for (const i of indices ?? iterableItems.keys()) {
                const nodePointer = iterableItems[i];
                if (nodePointer.id === parentNodeId || this.nodeIdToJsPathSource.has(nodePointer.id))
                    continue;
                this.nodeIdToJsPathSource.set(nodePointer.id, {
                    isFromIterable: true,
                    jsPath: [...cleanJsPath, String(i)],
                    parentNodeId,
                });
            }
        }
    }
    getJsPathMethod(jsPath) {
        const last = jsPath[jsPath.length - 1];
        return Array.isArray(last) ? last[0] : '';
    }
}
exports.JsPath = JsPath;
//# sourceMappingURL=JsPath.js.map