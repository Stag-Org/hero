"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
class NodeFactory {
    // Resolving a thenable with itself would recurse. Hide then for the
    // resolution chain, but allow an already consumed collection to refresh.
    static deferThen(instance, state) {
        if (typeof instance.then !== 'function')
            return;
        const own = Object.getOwnPropertyDescriptor(instance, 'then');
        instance.then = null;
        const restore = () => {
            if (state.restoreThen !== restore)
                return;
            delete state.restoreThen;
            if (own)
                Object.defineProperty(instance, 'then', own);
            else
                delete instance.then;
        };
        state.restoreThen = restore;
        process.nextTick(restore);
    }
    constructor(getState, setState, awaitedHandler) {
        this.getState = getState;
        this.setState = setState;
        this.awaitedHandler = awaitedHandler;
    }
    async createInstanceWithNodePointer(instance, nodePointer) {
        const { awaitedOptions, awaitedPath, createInstanceName } = this.getState(instance);
        const state = nodePointer ?? (await this.awaitedHandler.createNodePointer(instance));
        if (!state?.id) {
            return null;
        }
        let createNewInstance = NodeFactory.instanceCreatorsByName[createInstanceName];
        if (state.type) {
            const typeCreator = NodeFactory.instanceCreatorsByName[`create${state.type}`];
            if (typeCreator)
                createNewInstance = typeCreator;
        }
        const newAwaitedPath = state?.id ? awaitedPath.withNodeId(awaitedPath.parent, state?.id) : awaitedPath;
        const newInstance = createNewInstance(newAwaitedPath, awaitedOptions);
        this.setState(newInstance, {
            nodePointer: state,
        });
        // @ts-ignore
        newInstance.toJSON = () => {
            return {
                id: state.id,
                type: state.type,
                preview: state.preview,
            };
        };
        NodeFactory.deferThen(newInstance, this.getState(newInstance));
        return newInstance;
    }
    getNodePointer(instance) {
        return this.getState(instance).nodePointer;
    }
}
NodeFactory.instanceCreatorsByName = require('../impl/create');
exports.default = NodeFactory;
//# sourceMappingURL=NodeFactory.js.map