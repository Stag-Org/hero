"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = valueOrNode;
const AwaitedHandler_1 = __importDefault(require("./AwaitedHandler"));
const NodeFactory_1 = __importDefault(require("./NodeFactory"));
const StateMachine_1 = __importDefault(require("./StateMachine"));
// State lives on the instance under one shared symbol, so this handler reads any class's state.
const { getState, setState } = (0, StateMachine_1.default)();
const awaitedHandler = new AwaitedHandler_1.default('ValueOrNode', getState, setState);
const nodeFactory = new NodeFactory_1.default(getState, setState, awaitedHandler);
/**
 * Some property names are an object on one element type and a plain value on another: `content` is a string on
 * `<meta>` and a DocumentFragment on `<template>`. The super classes (SuperElement, SuperHTMLElement, SuperNode) mix in
 * every element type, and ClassMixer lets the last mixin's getter win, so those reads resolved by whichever type sorted
 * last. This keeps the object (so chained calls such as `template.content.querySelector()` still build a path) but
 * makes awaiting it resolve to what the page returns: the plain value, or the object when the page returns a node or
 * collection (#205).
 */
function valueOrNode(instance) {
    Object.defineProperty(instance, 'then', {
        configurable: true,
        enumerable: false,
        writable: true,
        value(onfulfilled, onrejected) {
            return resolveValueOrNode(instance).then(onfulfilled, onrejected);
        },
    });
    return instance;
}
async function resolveValueOrNode(instance) {
    const { value, nodePointer } = await awaitedHandler.getValueOrNodePointer(instance);
    if (nodePointer?.id) {
        return await nodeFactory.createInstanceWithNodePointer(instance, nodePointer);
    }
    return value ?? null;
}
//# sourceMappingURL=ValueOrNode.js.map