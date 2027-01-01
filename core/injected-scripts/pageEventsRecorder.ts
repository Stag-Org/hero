// NOTE: do not use node dependencies

import type { IDomChangeEvent, INodeData } from '@stag-org/hero-interfaces/IDomChangeEvent';
import type { IMouseEvent } from '@stag-org/hero-interfaces/IMouseEvent';
import type { IFocusEvent } from '@stag-org/hero-interfaces/IFocusEvent';
import type { IScrollEvent } from '@stag-org/hero-interfaces/IScrollEvent';
import type { ILoadEvent } from '@stag-org/hero-interfaces/ILoadEvent';
import type ITypeSerializer from '@stag-org/commons/interfaces/ITypeSerializer';

declare global {
  let TypeSerializer: ITypeSerializer;

  interface Window {
    extractDomChanges(): PageRecorderResultSet;
    flushPageRecorder(id: string): void;
    checkForShadowRoot(host: Element): void;
    listenToInteractionEvents(): void;
    trackElement(element: Element): void;
    doNotTrackElement(element: Element): void;
  }
}
declare const callback: (name: string, data: string) => void;
declare const callbackName: string;
const eventsCallback = callback.bind(null, callbackName) as (data: string) => void;

enum DomActionType {
  newDocument = 0,
  location = 1,
  added = 2,
  removed = 3,
  text = 4,
  attribute = 5,
  property = 6,
}

const MutationRecordType = {
  attributes: 'attributes',
  childList: 'childList',
  characterData: 'characterData',
};

// exporting a type is ok. Don't export variables or will blow up the page
export type PageRecorderResultSet = [
  IDomChangeEvent[],
  IMouseEvent[],
  IFocusEvent[],
  IScrollEvent[],
  ILoadEvent[],
  string?,
];
const SHADOW_NODE_TYPE = 40;

const hiddenTags = new Set<string>([
  'STYLE',
  'SCRIPT',
  'FRAME',
  'IFRAME',
  'META',
  'LINK',
  'BODY',
  'HEAD',
  'TITLE',
]);
let lastUploadDate: number;

function upload(records: PageRecorderResultSet) {
  try {
    if (!records.some(x => x?.length)) {
      return;
    }

    eventsCallback(JSON.stringify(records));
    lastUploadDate = Date.now();
    return true;
  } catch (err) {
    console.log(`ERROR calling page recorder callback: ${String(err)}`, err);
  }
  return false;
}

let eventCounter = 0;

function idx() {
  return (eventCounter += 1);
}

let isStarted = false;

class PageEventsRecorder {
  private readonly domChanges: IDomChangeEvent[] = [];
  private readonly mouseEvents: IMouseEvent[] = [];
  private readonly focusEvents: IFocusEvent[] = [];
  private readonly scrollEvents: IScrollEvent[] = [];
  private readonly loadEvents: ILoadEvent[] = [];
  private readonly doNotTrackElementsById = new Map<number, Element>();

  private nodeIdToParentNodeId: { [nodeId: number]: number | undefined } = {};
  private location = window.self.location.href;
  private uploadOnDelay?: number;

  private isListeningForInteractionEvents = false;

  private readonly elementsToTrack = new WeakSet<Node>();
  private readonly propertyTrackingElements = new Map<Node, Map<string, string | boolean>>();
  private readonly stylesheets = new Map<HTMLStyleElement | HTMLLinkElement, string[]>();

  private readonly qualifiedNames = new WeakMap<Element, Map<string, string>>();
  private readonly detached = new WeakMap<
    Node,
    { observer: MutationObserver; records: MutationRecord[] }
  >();
  private readonly observer: MutationObserver;
  private recordedDocument?: Document;

  constructor() {
    this.observer = new MutationObserver(this.onMutation.bind(this));
    const onLocation = (): void => this.getLocationChange(Date.now());
    // pushState and replaceState can both occur before the next mutation.
    (window as Window & { navigation?: EventTarget }).navigation?.addEventListener(
      'currententrychange',
      onLocation,
    );
    window.addEventListener('hashchange', onLocation);
    window.addEventListener('popstate', onLocation);

    if (document) {
      this.recordDocument();
      this.uploadChanges();
    }
  }

  public start() {
    if (isStarted && this.recordedDocument === document) return;
    isStarted = true;
    this.recordDocument();
    this.uploadChanges();
  }

  private recordDocument(): void {
    // A child frame can replace its initial empty document while retaining
    // the recorder. The old observer cannot see the replacement's children.
    if (!document || this.recordedDocument === document) return;
    if (this.recordedDocument) {
      this.observer.disconnect();
      this.nodeIdToParentNodeId = {};
      this.propertyTrackingElements.clear();
      this.stylesheets.clear();
      this.doNotTrackElementsById.clear();
      this.isListeningForInteractionEvents = false;
    }

    this.recordedDocument = document;
    this.location = window.self.location.href;
    const stamp = Date.now();
    this.pushChange(DomActionType.newDocument, { id: -1, textContent: this.location }, stamp);
    const serial = this.serializeNode(document);
    if (serial) this.pushChange(DomActionType.added, serial, stamp);
    this.serializeChildren(document, stamp, new Map());
    this.observer.observe(document, {
      attributes: true,
      childList: true,
      subtree: true,
      characterData: true,
    });
  }

  public trackElement(element: Element): void {
    this.elementsToTrack.add(element);
  }

  public doNotTrackElement(element: Element): void {
    const nodeId = NodeTracker.track(element);
    if (nodeId !== undefined) this.doNotTrackElementsById.set(nodeId, element);
  }

  public extractChanges(): PageRecorderResultSet {
    this.recordDocument();
    this.convertMutationsToChanges(this.observer.takeRecords());
    return this.pageResultset;
  }

  public flushAndReturnLists(id: string): void {
    // open roots attached after their host was recorded have no mutation to report them
    window.ShadowRoots?.registerOpenRoots();
    const changes = recorder.extractChanges();

    recorder.resetLists();
    changes.push(id);
    upload(changes);
  }

  public trackFocus(eventType: FocusType, focusEvent: FocusEvent) {
    // focusin can fire synchronously before the observer callback.
    if (!NodeTracker.has(focusEvent.target as Node))
      this.convertMutationsToChanges(this.observer.takeRecords());
    const nodeId = NodeTracker.getNodeId(focusEvent.target as Node);
    const relatedNodeId = NodeTracker.getNodeId(focusEvent.relatedTarget as Node);
    const time = Date.now();
    const event = [eventType as any, nodeId, relatedNodeId, time] as IFocusEvent;
    this.focusEvents.push(event);
    this.getPropertyChanges(time);
  }

  public trackMouse(eventType: MouseEventType, mouseEvent: MouseEvent) {
    const nodeId = NodeTracker.getNodeId(mouseEvent.target as Node);
    const relatedNodeId = NodeTracker.getNodeId(mouseEvent.relatedTarget as Node);
    const event = [
      eventType,
      mouseEvent.pageX,
      mouseEvent.pageY,
      // might not want to do this - causes reflow
      mouseEvent.offsetX,
      mouseEvent.offsetY,
      mouseEvent.buttons,
      nodeId,
      relatedNodeId,
      Date.now(),
    ] as IMouseEvent;

    this.mouseEvents.push(event);

    if ('replayInteractions' in window) {
      const [, pageX, pageY, offsetX, offsetY, buttons] = event;
      window.replayInteractions(undefined, {
        buttons,
        frameIdPath: '',
        offsetX,
        pageX,
        pageY,
        offsetY,
        targetNodeId: nodeId,
      });
    }
  }

  public trackScroll(scrollX: number, scrollY: number) {
    this.scrollEvents.push([scrollX, scrollY, Date.now()]);
  }

  public onLoadEvent(name: string, timestamp: number) {
    this.start();
    this.loadEvents.push([name, window.self.location.href, timestamp]);
    this.uploadChanges();
  }

  public checkForAllPropertyChanges() {
    this.getPropertyChanges(Date.now());
  }

  public checkForShadowRoot(host: Element): void {
    // a host the recorder has not serialized yet gets its shadow root when it is serialized
    if (!host || !NodeTracker.has(host)) return;
    this.serializeShadowRoot(host, Date.now(), new Map());
  }

  public get pageResultset(): PageRecorderResultSet {
    return [
      [...this.domChanges],
      [...this.mouseEvents],
      [...this.focusEvents],
      [...this.scrollEvents],
      [...this.loadEvents],
    ];
  }

  public resetLists() {
    this.domChanges.length = 0;
    this.mouseEvents.length = 0;
    this.focusEvents.length = 0;
    this.scrollEvents.length = 0;
    this.loadEvents.length = 0;
  }

  public disconnect() {
    this.extractChanges();
    this.observer.disconnect();
    this.uploadChanges();
  }

  public uploadChanges() {
    if (upload(this.pageResultset)) {
      this.resetLists();
    }
  }

  public listenToInteractionEvents() {
    if (this.isListeningForInteractionEvents) return;
    this.isListeningForInteractionEvents = true;
    for (const event of ['input', 'keydown', 'change']) {
      document.addEventListener(event, this.checkForAllPropertyChanges.bind(this), {
        capture: true,
        passive: true,
      });
    }

    document.addEventListener('mousemove', e => this.trackMouse(MouseEventType.MOVE, e), {
      capture: true,
      passive: true,
    });

    document.addEventListener('mousedown', e => this.trackMouse(MouseEventType.DOWN, e), {
      capture: true,
      passive: true,
    });

    document.addEventListener('mouseup', e => this.trackMouse(MouseEventType.UP, e), {
      capture: true,
      passive: true,
    });

    document.addEventListener('mouseover', e => this.trackMouse(MouseEventType.OVER, e), {
      capture: true,
      passive: true,
    });

    document.addEventListener('mouseleave', e => this.trackMouse(MouseEventType.OUT, e), {
      capture: true,
      passive: true,
    });

    document.addEventListener('focusin', e => this.trackFocus(FocusType.IN, e), {
      capture: true,
      passive: true,
    });

    document.addEventListener('focusout', e => this.trackFocus(FocusType.OUT, e), {
      capture: true,
      passive: true,
    });

    document.addEventListener('scroll', () => this.trackScroll(window.scrollX, window.scrollY), {
      capture: true,
      passive: true,
    });
  }

  private getLocationChange(changeUnixTime: number) {
    const currentLocation = window.self.location.href;
    if (this.location !== currentLocation) {
      this.location = currentLocation;
      const timestamp = changeUnixTime || Date.now();
      this.pushChange(DomActionType.location, { id: -1, textContent: currentLocation }, timestamp);
      this.trackScroll(window.scrollX, window.scrollY);
    }
  }

  private getPropertyChanges(changeUnixTime: number) {
    for (const [input, propertyMap] of this.propertyTrackingElements) {
      let properties: INodeData['properties'];
      for (const [propertyName, value] of propertyMap) {
        const newPropValue = (input as unknown as Record<string, string | boolean>)[propertyName];
        if (newPropValue !== value) {
          if (!properties) properties = {};
          properties[propertyName] = newPropValue;
          propertyMap.set(propertyName, newPropValue);
        }
      }
      const nodeId = NodeTracker.getNodeId(input);
      if (properties && nodeId !== undefined) {
        this.pushChange(DomActionType.property, { id: nodeId, properties }, changeUnixTime);
      }
    }
  }

  /** null when the rules can't be read (a cross-origin stylesheet) */
  private stylesheetRules(element: HTMLStyleElement): string[] | null {
    const result: string[] = [];
    // don't record the text content of scripts
    if (!element || !element.sheet) return result;
    if (!(element.sheet instanceof CSSStyleSheet)) return [];

    try {
      for (const rule of element.sheet.cssRules) {
        result.push(rule.cssText);
      }
      return result;
    } catch (err) {
      // can't track cors stylesheet rules
      return null;
    }
  }

  private trackStylesheet(element: HTMLStyleElement): string[] | null | undefined {
    if (!element || this.stylesheets.has(element)) return;
    if (!element.sheet || !(element.sheet instanceof CSSStyleSheet)) return;

    const storeStartingStyle = !!(element.textContent ?? '').trim();
    let startingStyle: string[] | null = [];
    if (storeStartingStyle) {
      startingStyle = this.stylesheetRules(element);
    }
    if (startingStyle !== null) this.stylesheets.set(element, startingStyle);
    return startingStyle;
  }

  private checkForStylesheetChanges(changeUnixTime: number) {
    const timestamp = changeUnixTime || Date.now();
    for (const [style, current] of this.stylesheets) {
      const nodeId = NodeTracker.getNodeId(style);
      if (!style.sheet || !style.isConnected) continue;
      const newPropValue = this.stylesheetRules(style);
      // rules that can no longer be read, or a stylesheet no longer tracked, have nothing to record
      if (newPropValue === null || nodeId === undefined) continue;
      if (newPropValue.toString() !== current.toString()) {
        this.pushChange(
          DomActionType.property,
          { id: nodeId, properties: { 'sheet.cssRules': newPropValue } },
          timestamp,
        );
        this.stylesheets.set(style, newPropValue);
      }
    }
  }

  private onMutation(mutations: MutationRecord[]) {
    this.convertMutationsToChanges(mutations);
    // debounce uploads
    if (document.readyState === 'complete') {
      clearTimeout(this.uploadOnDelay);
      this.uploadOnDelay = setTimeout(this.uploadChanges.bind(this), 50) as any;
    }
  }

  private convertMutationsToChanges(mutations: MutationRecord[], stamp = Date.now()): void {
    this.getLocationChange(stamp);
    this.getPropertyChanges(stamp);

    const addedNodeMap = new Map<Node, INodeData>();
    const removedNodes = new Set<Node>();

    for (const mutation of mutations) {
      const { type, target } = mutation;
      if (!NodeTracker.has(target) || this.elementsToTrack.has(target)) {
        this.serializeNodeToRoot(target, stamp, addedNodeMap);
        this.elementsToTrack.delete(target);
      }

      if (type === MutationRecordType.childList) {
        let isFirstRemoved = true;
        for (let i = 0, length = mutation.removedNodes.length; i < length; i += 1) {
          const node = mutation.removedNodes[i];
          removedNodes.add(node);
          if (!NodeTracker.has(node)) continue;
          const serial = this.serializeNode(node);
          if (!serial) continue;
          serial.parentNodeId = NodeTracker.getNodeId(target);
          serial.previousSiblingId = NodeTracker.getNodeId(
            isFirstRemoved ? mutation.previousSibling : node.previousSibling,
          );
          this.pushChange(DomActionType.removed, serial, stamp);
          if (
            !node.isConnected &&
            !this.detached.has(node) &&
            !this.doNotTrackElementsById.has(serial.id)
          ) {
            // MutationObserver stops reporting a detached subtree after this callback.
            // Hold its changes locally until the subtree becomes visible again.
            const records: MutationRecord[] = [];
            const observer = new MutationObserver(batch => {
              for (const record of batch) records.push(record);
            });
            observer.observe(node, {
              childList: true,
              attributes: true,
              characterData: true,
              subtree: true,
            });
            this.detached.set(node, { observer, records });
          }
          isFirstRemoved = false;
        }

        // A batch of changes includes changes in a set of nodes.
        // Since we're flattening, only the first one should be added after the mutation sibling.
        let previousAdded = mutation.previousSibling;
        for (let i = 0, length = mutation.addedNodes.length; i < length; i += 1) {
          const node = mutation.addedNodes[i];
          const detached = this.detached.get(node);
          if (detached) {
            this.detached.delete(node);
            const records = detached.records.concat(detached.observer.takeRecords());
            detached.observer.disconnect();
            if (records.length) this.convertMutationsToChanges(records, stamp);
          }
          const serial = this.serializeNode(node);
          if (!serial) continue;
          serial.parentNodeId = NodeTracker.getNodeId(target);
          serial.previousSiblingId = NodeTracker.getNodeId(previousAdded);
          previousAdded = node;
          // if we get a re-order of nodes, sometimes we'll remove nodes, and add them again
          const existing = addedNodeMap.get(node);
          if (existing && !removedNodes.has(node)) {
            if (
              existing.previousSiblingId === serial.previousSiblingId &&
              existing.parentNodeId === serial.parentNodeId
            ) {
              continue;
            }
          }
          addedNodeMap.set(node, serial);
          this.pushChange(DomActionType.added, serial, stamp);
        }
      }

      if (type === MutationRecordType.attributes) {
        // don't store
        if (!NodeTracker.has(target)) {
          this.serializeNodeToRoot(target, stamp, addedNodeMap);
        }
        const local = mutation.attributeName;
        if (!local) continue;
        const el = target as Element;
        const ns = mutation.attributeNamespace;
        const attr = el.getAttributeNodeNS(ns, local);
        const attributeName =
          attr?.name ?? (ns && this.qualifiedNames.get(el)?.get(ns + '|' + local)) ?? local;
        if (attr?.namespaceURI) this.rememberName(el, attr);
        let serial = addedNodeMap.get(target) || this.serializeNode(target);
        if (!serial || !attributeName) continue;

        let shouldPushChange = !addedNodeMap.has(target);

        // sometimes we get 1 change per attribute - put them all in one change
        const previous = this.domChanges[this.domChanges.length - 1];
        if (
          previous &&
          previous[0] === DomActionType.attribute &&
          previous[2] === stamp &&
          previous[1].id === serial.id
        ) {
          serial = previous[1];
          shouldPushChange = false;
        }

        serial.attributes ??= {};
        serial.attributes[attributeName] = attr?.value ?? null;
        if (mutation.attributeNamespace && mutation.attributeNamespace !== '') {
          serial.attributeNamespaces ??= {};
          serial.attributeNamespaces[attributeName] = mutation.attributeNamespace;
        }

        if (shouldPushChange) {
          this.pushChange(DomActionType.attribute, serial, stamp);
        }
      }

      if (type === MutationRecordType.characterData) {
        const serial = this.serializeNode(target);
        if (!serial) continue;
        serial.textContent = target.textContent ?? undefined;
        this.pushChange(DomActionType.text, serial, stamp);
      }
    }

    for (const [node] of addedNodeMap) {
      // A batch of changes (setting innerHTML) will send nodes in a hierarchy instead of
      // individually so we need to extract child nodes into flat hierarchy
      this.serializeChildren(node, stamp, addedNodeMap);
    }

    this.checkForStylesheetChanges(stamp);
  }

  private serializeNodeToRoot(node: Node, changeTime: number, addedNodeMap: Map<Node, INodeData>) {
    if (NodeTracker.has(node) && !this.elementsToTrack.has(node)) {
      return this.serializeNode(node);
    }

    const serial = this.serializeNode(node);
    if (!serial) return;

    serial.parentNodeId = NodeTracker.getNodeId(node.parentNode);
    if (!serial.parentNodeId && node.parentNode) {
      const parentSerial = this.serializeNodeToRoot(node.parentNode, changeTime, addedNodeMap);
      serial.parentNodeId = parentSerial?.id;
    }
    serial.previousSiblingId = NodeTracker.getNodeId(node.previousSibling);
    if (!serial.previousSiblingId && node.previousSibling) {
      const previous = this.serializeNodeToRoot(node.previousSibling, changeTime, addedNodeMap);
      serial.previousSiblingId = previous?.id;
    }
    this.pushChange(DomActionType.added, serial, changeTime);
    addedNodeMap.set(node, serial);
    return serial;
  }

  private serializeChildren(
    node: Node,
    changeTime: number,
    addedNodes: Map<Node, INodeData>,
  ): void {
    const parentId = NodeTracker.getNodeId(node);
    if (node instanceof HTMLTemplateElement && !NodeTracker.has(node.content)) {
      const fragment = this.serializeNode(node.content)!;
      fragment.parentNodeId = parentId;
      this.pushChange(DomActionType.added, fragment, changeTime);
      this.serializeChildren(node.content, changeTime, addedNodes);
      this.observer.observe(node.content, {
        attributes: true,
        childList: true,
        subtree: true,
        characterData: true,
      });
    }
    for (const child of node.childNodes) {
      const nodeId = NodeTracker.getNodeId(child);
      const knownParentId = nodeId !== undefined ? this.nodeIdToParentNodeId[nodeId] : undefined;
      const hasChangedParent = parentId !== knownParentId;

      if (!NodeTracker.has(child) || hasChangedParent) {
        const serial = this.serializeNode(child);
        if (!serial) continue;
        serial.parentNodeId = parentId;
        serial.previousSiblingId = NodeTracker.getNodeId(child.previousSibling);
        addedNodes.set(child, serial);
        this.pushChange(DomActionType.added, serial, changeTime);
        this.serializeChildren(child, changeTime, addedNodes);
      }
    }

    for (const element of [node, ...node.childNodes] as Element[]) {
      this.serializeShadowRoot(element, changeTime, addedNodes);
    }
  }

  private serializeShadowRoot(
    element: Element,
    changeTime: number,
    addedNodes: Map<Node, INodeData>,
  ): void {
    const hostId = NodeTracker.getNodeId(element);
    if (hostId !== undefined && this.doNotTrackElementsById.has(hostId)) return;
    const shadowRoot = element.shadowRoot;
    if (!shadowRoot) {
      // a custom element may have a closed root: the agent checks noted hosts (#40)
      if (element.localName?.includes('-')) window.ShadowRoots?.noteHost(element);
      return;
    }
    if (NodeTracker.has(shadowRoot)) return;

    const serial = this.serializeNode(shadowRoot);
    if (!serial) return;
    serial.parentNodeId = NodeTracker.getNodeId(element);
    this.pushChange(DomActionType.added, serial, changeTime);
    this.serializeChildren(shadowRoot, changeTime, addedNodes);
    this.observer.observe(shadowRoot, {
      attributes: true,
      childList: true,
      subtree: true,
      characterData: true,
    });
  }

  private rememberName(element: Element, attr: Attr): void {
    let names = this.qualifiedNames.get(element);
    if (!names) this.qualifiedNames.set(element, (names = new Map()));
    names.set(attr.namespaceURI + '|' + attr.localName, attr.name);
  }

  private serializeNode(node: Node | null): INodeData | undefined {
    if (node === null) {
      return undefined;
    }

    const id = NodeTracker.getNodeId(node);
    // A frame can already have a node ID before its first recording. Only
    // reuse the ID alone after we have emitted an add record for this node.
    if (
      id !== undefined &&
      Object.prototype.hasOwnProperty.call(this.nodeIdToParentNodeId, id) &&
      !this.elementsToTrack.has(node)
    ) {
      return { id };
    }

    const data: INodeData = {
      nodeType: node.nodeType,
      // track always gives a (non-null) node an id
      id: NodeTracker.track(node)!,
    };

    if (node instanceof ShadowRoot) {
      data.nodeType = SHADOW_NODE_TYPE;
      return data;
    }

    switch (data.nodeType) {
      case Node.COMMENT_NODE:
      case Node.TEXT_NODE:
        data.textContent = node.textContent ?? undefined;
        break;

      case Node.DOCUMENT_TYPE_NODE:
        data.textContent = new XMLSerializer().serializeToString(node);
        break;

      case Node.ELEMENT_NODE:
        const element = node as Element;
        data.tagName = element.tagName;
        if (element.namespaceURI && element.namespaceURI !== defaultNamespaceUri) {
          data.namespaceUri = element.namespaceURI;
        }

        if (element.attributes.length) {
          data.attributes = {};
          for (let i = 0, length = element.attributes.length; i < length; i += 1) {
            const attr = element.attributes[i];
            data.attributes[attr.name] = attr.value;
            if (attr.namespaceURI && attr.namespaceURI !== defaultNamespaceUri) {
              this.rememberName(element, attr);
              if (!data.attributeNamespaces) data.attributeNamespaces = {};
              data.attributeNamespaces[attr.name] = attr.namespaceURI;
            }
          }
        }

        let propertyChecks: Map<string, string | boolean> | undefined;
        let properties: NonNullable<INodeData['properties']> | undefined;
        for (const prop of propertiesToCheck) {
          if (prop in element) {
            // don't store LI value as a property
            if (prop === 'value' && data.tagName === 'LI') continue;
            if (!propertyChecks || !properties) {
              propertyChecks = new Map();
              properties = {};
              data.properties = properties;
              this.propertyTrackingElements.set(node, propertyChecks);
            }
            const propValue = (element as unknown as Record<string, string | boolean>)[prop];
            propertyChecks.set(prop, propValue);
            properties[prop] = propValue;
          }
        }

        if (data.tagName === 'STYLE') {
          this.trackStylesheet(element as HTMLStyleElement);
          // Text nodes carry inline CSS. Assigning it on the parent too duplicates the rule.
        }

        if (!this.isListeningForInteractionEvents && !hiddenTags.has(data.tagName)) {
          this.listenToInteractionEvents();
        }

        break;
    }

    return data;
  }

  private pushChange(action: DomActionType, serial: INodeData, timestamp: number): void {
    if (action === DomActionType.added) {
      this.nodeIdToParentNodeId[serial.id] = serial.parentNodeId;

      const previousSiblingId = serial.previousSiblingId;
      if (previousSiblingId !== undefined && this.doNotTrackElementsById.has(previousSiblingId)) {
        // get previous node that's tracked
        let previousNode: ChildNode | null | undefined =
          this.doNotTrackElementsById.get(previousSiblingId);
        let nodeId: number | undefined;
        do {
          previousNode = previousNode?.previousSibling;
          nodeId = NodeTracker.getNodeId(previousNode);
        } while (previousNode && nodeId !== undefined && this.doNotTrackElementsById.has(nodeId));
        serial.previousSiblingId = nodeId;
      }
    }
    // don't include this if it's hero id
    if (this.doNotTrackElementsById.has(serial.id)) {
      return;
    }
    this.domChanges.push([action, serial, timestamp, idx()]);
  }
}

const defaultNamespaceUri = 'http://www.w3.org/1999/xhtml';
const propertiesToCheck = ['value', 'selected', 'selectedIndex', 'checked'];

const recorder = new PageEventsRecorder();
window.extractDomChanges = () => recorder.extractChanges();
window.trackElement = element => recorder.trackElement(element);
window.flushPageRecorder = (id: string) => recorder.flushAndReturnLists(id);
window.checkForShadowRoot = host => recorder.checkForShadowRoot(host);
// the agent registers each shadow root it finds over DevTools, including closed ones (#40)
window.ShadowRoots?.onRegistered(root => recorder.checkForShadowRoot(root.host));
window.listenToInteractionEvents = () => recorder.listenToInteractionEvents();
window.doNotTrackElement = element => recorder.doNotTrackElement(element);

const interval = setInterval(() => {
  if (!lastUploadDate || Date.now() - lastUploadDate > 1e3) {
    // if we haven't uploaded in 1 second, make sure nothing is pending
    requestAnimationFrame(() => recorder.uploadChanges());
  }
}, 500);

window.PaintEvents.onEventCallbackFn = (paintEvent, timestamp) => {
  if (paintEvent === 'FirstContentfulPaint') {
    recorder.start();
  } else {
    recorder.onLoadEvent(paintEvent, timestamp);
  }
};

window.addEventListener('beforeunload', () => {
  recorder.extractChanges();
  recorder.uploadChanges();
});
window.addEventListener('pagehide', event => {
  if (event.persisted) {
    recorder.extractChanges();
    recorder.uploadChanges();
    return;
  }
  clearInterval(interval);
  recorder.disconnect();
});

// need duplicate since this is a variable - not just a type
enum MouseEventType {
  MOVE = 0,
  DOWN = 1,
  UP = 2,
  OVER = 3,
  OUT = 4,
}

enum FocusType {
  IN = 0,
  OUT = 1,
}
