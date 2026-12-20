import AwaitedHandler from './AwaitedHandler';
import NodeFactory, { IRemoteNodeProperties } from './NodeFactory';
import StateMachine from './StateMachine';

// State lives on the instance under one shared symbol, so this handler reads any class's state.
const { getState, setState } = StateMachine<any, IRemoteNodeProperties>();
const awaitedHandler = new AwaitedHandler<any>('ValueOrNode', getState, setState);
const nodeFactory = new NodeFactory<any>(getState, setState, awaitedHandler);

/**
 * Some property names are an object on one element type and a plain value on another: `content` is a string on
 * `<meta>` and a DocumentFragment on `<template>`. The super classes (SuperElement, SuperHTMLElement, SuperNode) mix in
 * every element type, and ClassMixer lets the last mixin's getter win, so those reads resolved by whichever type sorted
 * last. This keeps the object (so chained calls such as `template.content.querySelector()` still build a path) but
 * makes awaiting it resolve to what the page returns: the plain value, or the object when the page returns a node or
 * collection (#205).
 */
export default function valueOrNode<T extends object>(instance: T): T {
  Object.defineProperty(instance, 'then', {
    configurable: true,
    enumerable: false,
    writable: true,
    value(onfulfilled?: (value: any) => any, onrejected?: (reason: any) => any): Promise<any> {
      return resolveValueOrNode(instance).then(onfulfilled, onrejected);
    },
  });
  return instance;
}

async function resolveValueOrNode<T extends object>(instance: T): Promise<any> {
  const { value, nodePointer } = await awaitedHandler.getValueOrNodePointer(instance);
  if (nodePointer?.id) {
    return await nodeFactory.createInstanceWithNodePointer(instance, nodePointer);
  }
  return value ?? null;
}
