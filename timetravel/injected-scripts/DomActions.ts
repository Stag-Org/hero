import { IFrontendDomChangeEvent } from '@stag-org/hero-interfaces/IDomChangeEvent';

declare global {
  interface Window {
    getNodeById(id: number): Node | null | undefined;
    DomActions: typeof DomActions;
  }
}

// copied since we can't import data types
enum DomActionType {
  newDocument = 0,
  location = 1,
  added = 2,
  removed = 3,
  text = 4,
  attribute = 5,
  property = 6,
}
const preserveElements = new Set<string>(['HTML', 'HEAD', 'BODY']);
const svgNamespace = 'http://www.w3.org/2000/svg';

class DomActions {
  private static removedContents = new WeakMap<
    IFrontendDomChangeEvent,
    { children: Node[]; attributes: Attr[] }
  >();
  public static onFrameModifiedCallbacks: ((
    element: HTMLIFrameElement | HTMLFrameElement,
    change: IFrontendDomChangeEvent,
  ) => void)[] = [];

  public static replayDomEvent(event: IFrontendDomChangeEvent, isReverse = false): void {
    let { action } = event;
    if (action === DomActionType.newDocument) return this.onNewDocument(event);
    if (action === DomActionType.location) return this.onLocation(event, isReverse);

    if (isReverse) {
      if (action === DomActionType.added) action = DomActionType.removed;
      else if (action === DomActionType.removed) action = DomActionType.added;
    }

    if (this.isPreservedElement(event, isReverse)) return;

    let node: Node | undefined;
    let parentNode: Node | null | undefined;
    try {
      parentNode = this.getNode(isReverse ? event.previousParentNodeId : event.parentNodeId);
      if (
        event.nodeType === Node.DOCUMENT_FRAGMENT_NODE &&
        parentNode instanceof HTMLTemplateElement
      ) {
        NodeTracker.restore(event.nodeId, parentNode.content);
        return;
      }
      node = this.deserializeNode(event, parentNode as Element, isReverse);

      if (action === DomActionType.added) this.onNodeAdded(node, parentNode, event, isReverse);
      if (action === DomActionType.removed) this.onNodeRemoved(node, parentNode, event, isReverse);
      if (action === DomActionType.attribute)
        this.setNodeAttributes(node as Element, event, isReverse);
      if (action === DomActionType.property)
        this.setNodeProperties(node as Element, event, isReverse);
      if (action === DomActionType.text) {
        if (!isReverse) event.previousTextContent = node.textContent ?? '';
        node.textContent = (isReverse ? event.previousTextContent : event.textContent) ?? null;
      }
      if (node instanceof HTMLIFrameElement || node instanceof HTMLFrameElement) {
        this.onFrameModified(node, event);
      }
    } catch (error) {
      console.error('ERROR: applying action', error, { parentNode, node, event });
    }
  }

  public static getNode(id: number | null | undefined): Node | null | undefined {
    if (id === null || id === undefined) return null;
    return NodeTracker.getWatchedNodeWithId(id, false);
  }

  public static isNavigation(action: DomActionType): boolean {
    return action === DomActionType.location || action === DomActionType.newDocument;
  }

  private static onFrameModified(
    node: HTMLIFrameElement | HTMLFrameElement,
    event: IFrontendDomChangeEvent,
  ): void {
    for (const cb of this.onFrameModifiedCallbacks) {
      cb(node, event);
    }
  }

  private static isPreservedElement(event: IFrontendDomChangeEvent, isReverse: boolean): boolean {
    const { nodeId, nodeType } = event;

    if (nodeId && nodeType === document.DOCUMENT_NODE) {
      NodeTracker.restore(nodeId, document);
      return true;
    }

    if (nodeId && nodeType === document.DOCUMENT_TYPE_NODE) {
      if (document.doctype) NodeTracker.restore(nodeId, document.doctype);
      return true;
    }

    let tagName = event.tagName;
    if (!tagName) {
      const existing = this.getNode(nodeId);
      // if we're reversing, we can end up with the existing node as the nodeId
      if (existing) {
        if (existing === document || existing === document.doctype) return true;
        tagName = (existing as Element).tagName;
      }
    }
    if (!tagName || !preserveElements.has(tagName)) return false;

    const elem = document.querySelector(tagName);
    if (!elem) {
      debugLog('Preserved element doesnt exist!', tagName);
      return true;
    }

    let action = event.action;
    if (isReverse) {
      if (action === DomActionType.removed) action = DomActionType.added;
      else if (action === DomActionType.added) action = DomActionType.removed;
    }

    NodeTracker.restore(nodeId, elem);
    if (action === DomActionType.removed) {
      if (!isReverse)
        this.removedContents.set(event, {
          children: Array.from(elem.childNodes),
          attributes: Array.from(elem.attributes),
        });
      elem.innerHTML = '';
      for (const attr of Array.from(elem.attributes)) {
        elem.removeAttributeNS(attr.namespaceURI, attr.localName);
      }
      debugLog('WARN: script trying to remove preserved node', event, elem);
      return true;
    }

    if (action === DomActionType.added) {
      const prior = isReverse ? this.removedContents.get(event) : undefined;
      if (prior) elem.replaceChildren(...prior.children);
      else elem.innerHTML = '';
      if (prior) {
        for (const attr of prior.attributes) elem.setAttributeNodeNS(attr);
        this.removedContents.delete(event);
      }
      if (elem.tagName === 'BODY' && 'reattachUI' in window) {
        window.reattachUI();
      }
    }
    if (event.attributes) {
      this.setNodeAttributes(elem, event, isReverse);
    }
    if (event.properties) {
      this.setNodeProperties(elem, event, isReverse);
    }
    return true;
  }

  private static onNodeAdded(
    node: Node,
    parentNode: Node | null | undefined,
    event: IFrontendDomChangeEvent,
    isReverse: boolean,
  ) {
    if (!isReverse) this.trackPreviousState(node, event);

    if (!parentNode) {
      debugLog('WARN: parent node id not found', event);
      return;
    }

    const previousSiblingId = isReverse ? event.previousPreviousSiblingId : event.previousSiblingId;

    if (!previousSiblingId) {
      (parentNode as Element).prepend(node);
    } else {
      const previous = this.getNode(previousSiblingId);
      if (previous) {
        const next = previous.nextSibling;

        parentNode.insertBefore(node, next ?? null);
      }
    }
  }

  private static trackPreviousState(node: Node, event: IFrontendDomChangeEvent) {
    if (node.isConnected) {
      event.previousParentNodeId = node.parentNode ? NodeTracker.getNodeId(node.parentNode) : null;
      event.previousPreviousSiblingId = node.previousSibling
        ? NodeTracker.getNodeId(node.previousSibling)
        : null;
    }
  }

  private static onNodeRemoved(
    node: Node,
    parentNode: Node | null | undefined,
    event: IFrontendDomChangeEvent,
    isReverse: boolean,
  ) {
    if (!isReverse) this.trackPreviousState(node, event);

    if (!parentNode && isReverse) {
      node.parentNode?.removeChild(node);
      return;
    }
    if (!parentNode) {
      debugLog('WARN: parent node id not found', event);
      return;
    }

    if (parentNode.contains(node)) parentNode.removeChild(node);
    if (isReverse && parentNode) {
      if (!event.previousPreviousSiblingId) {
        (parentNode as Element).prepend(node);
      } else {
        const previousNode = NodeTracker.getWatchedNodeWithId(
          event.previousPreviousSiblingId,
          false,
        );
        parentNode.insertBefore(node, previousNode?.nextSibling ?? null);
      }
    }
  }

  private static onNewDocument(event: IFrontendDomChangeEvent) {
    const { textContent } = event;
    const href = textContent;

    if (!window.isMainFrame) {
      debugLog(
        'Location: (new document) %s, frame: %s, idx: %s',
        href,
        event.frameIdPath,
        event.eventIndex,
      );
      if (href && window.location.href !== href) {
        const sameDocument = window.location.href.split('#')[0] === href.split('#')[0];
        window.location.href = href;
        if (!sameDocument) return;
      }
      if (href && window.waitForFramesReady) window.parent.postMessage({ action: 'ready' }, '*');
      return;
    }

    window.scrollTo({ top: 0 });
  }

  private static onLocation(event: IFrontendDomChangeEvent, usePrevious = false) {
    debugLog('Location: href=%s', event.textContent);
    if (!usePrevious) {
      event.previousLocation = window.location.href;
    }
    const url = usePrevious ? event.previousLocation : event.textContent;
    window.history.replaceState({}, 'TimeTravel', url);
  }

  private static setNodeAttributes(
    node: Element,
    data: IFrontendDomChangeEvent,
    usePrevious = false,
  ) {
    const attributes = usePrevious ? data.previousAttributes : data.attributes;
    if (!attributes) return;

    const namespaces = data.attributeNamespaces;

    const loadPrevious = !usePrevious && !data.previousAttributes;
    const previousAttributes = loadPrevious ? (data.previousAttributes ??= {}) : undefined;

    for (const [name, value] of Object.entries(attributes)) {
      const ns = namespaces ? namespaces[name] : null;
      const local = ns ? name.split(':').pop()! : name;
      try {
        if (previousAttributes)
          previousAttributes[name] = ns ? node.getAttributeNS(ns, local) : node.getAttribute(name);
        if (name === 'xmlns' || name.startsWith('xmlns') || node.tagName === 'HTML' || !ns) {
          if (value === null) node.removeAttribute(name);
          else node.setAttribute(name, value as any);
        } else if (value === null) {
          node.removeAttributeNS(ns || null, local);
        } else {
          node.setAttributeNS(ns || null, name, value as any);
        }
      } catch (err) {
        if (
          !String(err).includes('not a valid attribute name') &&
          !String(err).includes('qualified name')
        )
          throw err;
      }
    }
  }

  private static setNodeProperties(
    node: Element,
    data: IFrontendDomChangeEvent,
    usePrevious = false,
  ) {
    const properties = usePrevious ? data.previousProperties : data.properties;
    if (!properties) return;
    const getPrevious = !usePrevious && !data.previousProperties;
    data.previousProperties ??= {};

    for (const [name, value] of Object.entries(properties)) {
      if (name === 'sheet.cssRules') {
        const sheet = (node as HTMLStyleElement).sheet as CSSStyleSheet;
        const newRules = value as string[];

        if (getPrevious)
          data.previousProperties[name] = Array.from(sheet.cssRules, rule => rule.cssText);
        while (sheet.cssRules.length > newRules.length) sheet.deleteRule(sheet.cssRules.length - 1);
        for (let i = 0; i < newRules.length; i += 1) {
          if (sheet.cssRules[i]?.cssText === newRules[i]) continue;
          if (i < sheet.cssRules.length) sheet.deleteRule(i);
          sheet.insertRule(newRules[i], i);
        }
      } else {
        const nodeProps = node as unknown as Record<string, unknown>;
        if (getPrevious)
          data.previousProperties[name] = nodeProps[name] as string | boolean | number;
        // Assigning a reflected default (e.g. checkbox 'on') creates an attribute.
        if (name !== 'value' || nodeProps[name] !== value) nodeProps[name] = value;
      }
    }
  }

  private static deserializeNode(
    data: IFrontendDomChangeEvent,
    parent: Element,
    isReverse: boolean,
  ): Node {
    let node = this.getNode(data.nodeId);
    if (node) {
      if (isReverse) return node;
      this.setNodeProperties(node as Element, data);
      this.setNodeAttributes(node as Element, data);
      if (data.textContent) node.textContent = data.textContent;
      return node;
    }

    const SHADOW_NODE_TYPE = 40;
    if (parent && typeof parent.attachShadow === 'function' && data.nodeType === SHADOW_NODE_TYPE) {
      // NOTE: we just make all shadows open in replay
      if (isReverse) {
        if (!parent.shadowRoot) throw new Error('No shadow root to reverse');
        node = parent.shadowRoot;
      } else {
        node = parent.attachShadow({ mode: 'open' });
        NodeTracker.restore(data.nodeId, node);
      }
      return node;
    }

    if (data.nodeType === Node.COMMENT_NODE) {
      node = document.createComment(data.textContent ?? '');
    } else if (data.nodeType === Node.TEXT_NODE) {
      node = document.createTextNode(data.textContent ?? '');
    } else if (data.nodeType === Node.ELEMENT_NODE && data.tagName) {
      if (data.tagName.toLowerCase() === 'script') {
        node = this.createInertScript(data.namespaceUri);
      } else if (data.namespaceUri) {
        node = document.createElementNS(data.namespaceUri, data.tagName);
      } else {
        node = document.createElement(data.tagName);
      }

      if (
        data.tagName === 'NOSCRIPT' &&
        'CSSStyleSheet' in window &&
        'adoptedStyleSheets' in document
      ) {
        const sheet = new CSSStyleSheet();
        // @ts-ignore
        sheet.replaceSync(
          `noscript { display:none !important; }
     noscript * { display:none !important; }`,
        );

        // @ts-ignore
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      }

      this.setNodeAttributes(node as Element, data);
      this.setNodeProperties(node as Element, data);
      if (data.textContent) {
        node.textContent = data.textContent;
      }
    }

    if (!node) throw new Error(`Unable to translate node! {nodeType: ${data.nodeType}}`);

    NodeTracker.restore(data.nodeId, node);

    return node;
  }

  private static createInertScript(namespaceUri?: string): Element {
    // the fragment parser marks a script as already started, so it never runs once inserted
    const container = document.createElement('div');
    container.innerHTML =
      namespaceUri === svgNamespace ? '<svg><script></script></svg>' : '<script></script>';
    const script = container.querySelector('script') as Element;
    if (!namespaceUri || script.namespaceURI === namespaceUri) return script;
    // other namespaces have no runnable script element
    return document.createElementNS(namespaceUri, 'script');
  }
}
window.DomActions = DomActions;
window.getNodeById = DomActions.getNode;
