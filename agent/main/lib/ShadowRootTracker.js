"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const IPendingWaitEvent_1 = require("@stag-org/commons/interfaces/IPendingWaitEvent");
const FramesManager_1 = require("./FramesManager");
const takeHostsExpression = `window.ShadowRoots ? window.ShadowRoots.takeHosts() : []`;
const registerFunction = `function registerShadowRoots(...roots) {
  if (!window.ShadowRoots) return;
  for (const root of roots) window.ShadowRoots.register(root);
}`;
/**
 * Hands closed shadow roots to the agent's isolated world, without changing anything in the page (#40).
 *
 * Hero used to replace Element.prototype.attachShadow in the page so every closed root was created open, which a page
 * can notice (a composed event's composedPath() then includes a closed root's inner nodes). Now the isolated world
 * notes the elements whose roots it needs (injected-scripts/ShadowRoots.ts): a JsPath that reads `shadowRoot` and
 * gets null, or a custom element the DOM recorder serializes. For each noted element, Chrome describes the element
 * with its shadow roots (DOM.describeNode, depth 0); each closed root is resolved into the isolated world and
 * registered there. Hero's scripts in that world then read it like an open root.
 *
 * Nothing runs until a script notes an element, and no DOM domain events are switched on.
 */
class ShadowRootTracker {
    constructor(logger) {
        this.logger = logger;
        this.checksByFrame = new Map();
        this.registeredByFrame = new WeakMap();
        this.checkCount = 0;
    }
    /**
     * Checks the elements the frame's isolated world noted. Resolves with the number of closed roots registered since
     * this call, including by a check that was already running: it may have taken the elements this caller noted.
     */
    checkHosts(frame) {
        const previous = this.checksByFrame.get(frame) ?? Promise.resolve(0);
        const registeredBefore = this.registeredByFrame.get(frame) ?? 0;
        const check = previous
            .catch(() => 0)
            .then(() => this.runCheck(frame))
            .then(() => (this.registeredByFrame.get(frame) ?? 0) - registeredBefore)
            .finally(() => {
            if (this.checksByFrame.get(frame) === check)
                this.checksByFrame.delete(frame);
        });
        this.checksByFrame.set(frame, check);
        return check;
    }
    close() {
        this.checksByFrame.clear();
    }
    async runCheck(frame) {
        const devtoolsSession = frame.devtoolsSession;
        if (!devtoolsSession.isConnected())
            return;
        // frames share a session and are checked at the same time, so each check releases only its own objects
        this.checkCount += 1;
        const objectGroup = `hero-shadow-roots-${this.checkCount}`;
        try {
            const contextId = await this.getIsolatedContextId(frame);
            const { result } = await devtoolsSession.send('Runtime.evaluate', {
                expression: takeHostsExpression,
                contextId,
                objectGroup,
            });
            if (!result?.objectId)
                return;
            const { result: properties } = await devtoolsSession.send('Runtime.getProperties', {
                objectId: result.objectId,
                ownProperties: true,
            });
            const hostObjectIds = properties
                .map(x => (/^\d+$/.test(x.name) ? x.value?.objectId : undefined))
                .filter((x) => !!x);
            if (!hostObjectIds.length)
                return;
            const rootObjectIds = [];
            await Promise.all(hostObjectIds.map(async (objectId) => {
                try {
                    const { node } = await devtoolsSession.send('DOM.describeNode', {
                        objectId,
                        depth: 0,
                    });
                    for (const root of node.shadowRoots ?? []) {
                        if (root.shadowRootType !== 'closed')
                            continue;
                        const { object } = await devtoolsSession.send('DOM.resolveNode', {
                            backendNodeId: root.backendNodeId,
                            executionContextId: contextId,
                            objectGroup,
                        });
                        if (object?.objectId)
                            rootObjectIds.push(object.objectId);
                    }
                }
                catch (error) {
                    // the element may be gone already
                    if (!this.isIgnorable(error))
                        throw error;
                }
            }));
            if (!rootObjectIds.length)
                return;
            await devtoolsSession.send('Runtime.callFunctionOn', {
                functionDeclaration: registerFunction,
                executionContextId: contextId,
                arguments: rootObjectIds.map(objectId => ({ objectId })),
            });
            this.registeredByFrame.set(frame, (this.registeredByFrame.get(frame) ?? 0) + rootObjectIds.length);
        }
        catch (error) {
            if (!this.isIgnorable(error)) {
                this.logger.info('ShadowRootTracker.checkError', { error, frameId: frame.id });
            }
        }
        finally {
            if (devtoolsSession.isConnected()) {
                devtoolsSession.send('Runtime.releaseObjectGroup', { objectGroup }).catch(() => null);
            }
        }
    }
    /**
     * The frame's isolated world for its current document. Asked here rather than through the frame's cached id, so a
     * check that races a navigation can't leave the frame holding the previous document's context.
     */
    async getIsolatedContextId(frame) {
        const { executionContextId } = await frame.devtoolsSession.send('Page.createIsolatedWorld', {
            frameId: frame.id,
            worldName: FramesManager_1.ISOLATED_WORLD,
            // param is misspelled in protocol
            grantUniveralAccess: true,
        });
        return executionContextId;
    }
    isIgnorable(error) {
        if (error instanceof IPendingWaitEvent_1.CanceledPromiseError)
            return true;
        const message = String(error?.message ?? '');
        return (message.includes('Target closed') ||
            message.includes('Session closed') ||
            message.includes('No node with given id') ||
            message.includes('No node found') ||
            message.includes('Could not find node') ||
            message.includes('Cannot find context') ||
            message.includes('does not belong to the document') ||
            message.includes('Frame with the given id was not found'));
    }
}
exports.default = ShadowRootTracker;
//# sourceMappingURL=ShadowRootTracker.js.map