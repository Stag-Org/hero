/**
 * Some property names are an object on one element type and a plain value on another: `content` is a string on
 * `<meta>` and a DocumentFragment on `<template>`. The super classes (SuperElement, SuperHTMLElement, SuperNode) mix in
 * every element type, and ClassMixer lets the last mixin's getter win, so those reads resolved by whichever type sorted
 * last. This keeps the object (so chained calls such as `template.content.querySelector()` still build a path) but
 * makes awaiting it resolve to what the page returns: the plain value, or the object when the page returns a node or
 * collection (#205).
 */
export default function valueOrNode<T extends object>(instance: T): T;
