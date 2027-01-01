import IExecJsPathResult from '@stag-org/unblocked-specification/agent/browser/IExecJsPathResult';
import type {
  IElementRect,
  IJsPath,
  IJsPathError,
  INodePointer,
  INodeVisibility,
  IPathStep,
} from '@stag-org/js-path';
import IPoint from '@stag-org/unblocked-specification/agent/browser/IPoint';
import type ITypeSerializer from '@stag-org/commons/interfaces/ITypeSerializer';

const pointerFnName = '__getNodePointer__';

declare global {
  let ObjectAtPath: any;
}

// injected into the page ahead of this script
declare const TypeSerializer: ITypeSerializer;

class JsPath {
  public static simulateOptionClick(jsPath: IJsPath): IExecJsPathResult<boolean> {
    const objectAtPath = new ObjectAtPath(jsPath);
    try {
      const currentObject = objectAtPath.lookup().objectAtPath;

      if (!currentObject || !(currentObject instanceof HTMLOptionElement)) {
        return objectAtPath.toReturnError(new Error('Option element not found'));
      }

      const element = currentObject as HTMLOptionElement;

      let didClick = false;
      const select = element.closest('select');
      if (select) {
        select.selectedIndex = -1;
        element.selected = true;
        select.dispatchEvent(new InputEvent('input', { bubbles: true }));
        select.dispatchEvent(new Event('change', { bubbles: true }));
        didClick = true;
      }

      return { value: didClick };
    } catch (error) {
      return objectAtPath.toReturnError(error as Error);
    }
  }

  public static async exec(
    jsPath: IJsPath,
    containerOffset: IPoint,
  ): Promise<IExecJsPathResult<any>> {
    const objectAtPath = new ObjectAtPath(jsPath, containerOffset);
    try {
      const result = <IExecJsPathResult<any>>{
        value: await objectAtPath.lookup().objectAtPath,
      };

      if (objectAtPath.missingShadowRoot) result.missingShadowRoot = true;
      if (
        (objectAtPath.hasNodePointerLoad || result.value instanceof Node) &&
        !isPrimitive(result.value)
      ) {
        // Async methods such as convertToBlob return a promise. Track the
        // resolved object, which owns the properties later paths will read.
        objectAtPath.objectAtPath = result.value;
        result.nodePointer = objectAtPath.extractNodePointer();
      }

      if (!result.nodePointer && objectAtPath.nodePath?.length) {
        const nodePath = [...objectAtPath.nodePath].reverse();
        for (const node of nodePath) {
          if (node instanceof HTMLElement) {
            ObjectAtPath.createNodePointer(node);
            break;
          }
        }
      }

      if (
        !objectAtPath.hasCustomMethodLookup &&
        (result.nodePointer?.iterableIsNodePointers ||
          (result.nodePointer as INodePointer | undefined)?.iterableNodePointerIndices ||
          result.value instanceof Node)
      ) {
        result.value = undefined;
      } else if (typeof TextTrack !== 'undefined' && result.value instanceof TextTrack) {
        const { id, kind, label, language, mode, cues } = result.value;
        result.value = {
          id,
          kind,
          label,
          language,
          mode,
          cues: cues
            ? Array.from(cues, cue => ({
                id: cue.id,
                startTime: cue.startTime,
                endTime: cue.endTime,
                text: 'text' in cue ? cue.text : undefined,
              }))
            : null,
        };
      } else if (result.value instanceof ValidityState) {
        // Validity flags are inherited getters, invisible to Object.keys.
        const state = result.value;
        result.value = {
          badInput: state.badInput,
          customError: state.customError,
          patternMismatch: state.patternMismatch,
          rangeOverflow: state.rangeOverflow,
          rangeUnderflow: state.rangeUnderflow,
          stepMismatch: state.stepMismatch,
          tooLong: state.tooLong,
          tooShort: state.tooShort,
          typeMismatch: state.typeMismatch,
          valid: state.valid,
          valueMissing: state.valueMissing,
        };
      } else if (
        (typeof result.value === 'number' && !Number.isFinite(result.value)) ||
        (!isPrimitive(result.value) && !isPojo(result.value))
      ) {
        result.isValueSerialized = true;
        result.value = TypeSerializer.replace(result.value);
      }

      if (result.nodePointer?.type === 'undefined') result.nodePointer = null;
      return result;
    } catch (error) {
      return objectAtPath.toReturnError(error as Error);
    }
  }
}

// / Object At Path Class //////

let lastContainerOffset: { x: number; y: number };

class ObjectAtPath {
  public missingShadowRoot = false;
  public objectAtPath: Node | any;
  public nodePath?: (Node | any)[];
  public hasNodePointerLoad?: boolean;
  public hasCustomMethodLookup = false;

  private _obstructedByElement?: Element;
  private lookupStep?: IPathStep;
  private lookupStepIndex = 0;
  private nodePointer?: INodePointer;

  public get closestElement(): Element | undefined {
    if (!this.objectAtPath) return;
    if (this.isTextNode) {
      return this.objectAtPath.parentElement;
    }
    return this.objectAtPath instanceof Element ? this.objectAtPath : undefined;
  }

  public get boundingClientRect() {
    return this.getElementRect(this.closestElement);
  }

  public get obstructedByElement() {
    if (this._obstructedByElement) return this._obstructedByElement;
    const element = this.closestElement;
    if (!element) return null;
    const { x, y, width, height } = geometryTarget(element).getBoundingClientRect();
    const centerX = round(x + width / 2);
    const centerY = round(y + height / 2);

    this._obstructedByElement = ObjectAtPath.elementFromPoint(centerX, centerY, element);
    return this._obstructedByElement;
  }

  public get obstructedByElementId() {
    const element = this.obstructedByElement;
    if (!element) return null;
    return NodeTracker.watchNode(element);
  }

  public get isObstructedByAnotherElement() {
    const overlapping = this.obstructedByElement;
    if (!overlapping) return false;

    // adjust coordinates to get more accurate results
    const element = this.closestElement;
    if (!element) return false;
    const target = geometryTarget(element);
    let hit: Element | null = overlapping;
    while (hit) {
      if (target.contains(hit)) return false;
      const root = hit.getRootNode();
      hit = root instanceof ShadowRoot ? root.host : null;
    }

    // make sure overlapping element is visible
    const style = getComputedStyle(overlapping);
    if (style?.visibility === 'hidden' || style?.display === 'none' || style?.opacity === '0') {
      return false;
    }

    // if this is another element, needs to be taking up >= 50% of element
    const overlappingBounds = overlapping.getBoundingClientRect();
    const thisRect = this.boundingClientRect;
    const isOverHalfWidth = overlappingBounds.width >= thisRect.width / 2;
    const isOverHalfHeight = overlappingBounds.height >= thisRect.height / 2;
    return isOverHalfWidth && isOverHalfHeight;
  }

  private get isTextNode() {
    return this.objectAtPath?.nodeType === this.objectAtPath?.TEXT_NODE;
  }

  constructor(
    readonly jsPath: IJsPath,
    readonly containerOffset: IPoint = lastContainerOffset,
  ) {
    if (!jsPath?.length) return;
    this.containerOffset = containerOffset ?? { x: 0, y: 0 };
    lastContainerOffset = this.containerOffset;

    // @ts-ignore - start listening for events since we've just looked up something on this frame
    if ('listenToInteractionEvents' in window) window.listenToInteractionEvents();

    if (
      Array.isArray(jsPath[jsPath.length - 1]) &&
      (jsPath[jsPath.length - 1] as unknown[])[0] === pointerFnName
    ) {
      this.hasNodePointerLoad = true;
      jsPath.pop();
    }
  }

  public getComputedVisibility(): INodeVisibility {
    this.hasNodePointerLoad = true;
    this.nodePointer = ObjectAtPath.createNodePointer(this.objectAtPath);

    const visibility: INodeVisibility = {
      // put here first for display
      isVisible: true,
      isClickable: false,
      nodeExists: !!this.objectAtPath,
    };
    if (!visibility.nodeExists) {
      visibility.isVisible = false;
      visibility.isClickable = false;
      return visibility;
    }

    visibility.isConnected = this.objectAtPath?.isConnected === true;
    const element = this.closestElement;
    visibility.hasContainingElement = !!element;

    if (!element) {
      visibility.isVisible = false;
      visibility.isClickable = false;
      return visibility;
    }

    const style = getComputedStyle(element);

    visibility.hasCssVisibility = style?.visibility !== 'hidden';
    visibility.hasCssDisplay = style?.display !== 'none';
    visibility.hasCssOpacity = style?.opacity !== '0';
    visibility.isUnobstructedByOtherElements = !this.isObstructedByAnotherElement;
    if (visibility.isUnobstructedByOtherElements === false) {
      // set: obstructed means there is an obstructing element
      visibility.obstructedByElementId = this.obstructedByElementId ?? undefined;
      visibility.obstructedByElementRect = this.getElementRect(this.obstructedByElement);
    }

    const rect = this.boundingClientRect;
    visibility.boundingClientRect = rect;
    visibility.hasDimensions = !(rect.width === 0 && rect.height === 0);
    visibility.isOnscreenVertical =
      rect.y + rect.height > this.containerOffset.y &&
      rect.y < window.innerHeight + this.containerOffset.y;
    visibility.isOnscreenHorizontal =
      rect.x + rect.width > this.containerOffset.x &&
      rect.x < window.innerWidth + this.containerOffset.x;

    visibility.isVisible =
      visibility.hasCssVisibility &&
      visibility.hasCssDisplay &&
      visibility.hasCssOpacity &&
      visibility.isConnected &&
      visibility.hasDimensions;

    visibility.isClickable =
      visibility.isVisible &&
      visibility.isOnscreenVertical &&
      visibility.isOnscreenHorizontal &&
      visibility.isUnobstructedByOtherElements;
    return visibility;
  }

  public lookup() {
    try {
      // track object as we navigate so we can extract properties along the way
      this.objectAtPath = window;
      this.nodePath = [window];
      this.lookupStepIndex = 0;
      if (this.jsPath[0] === 'window') {
        this.jsPath.shift();
        this.lookupStepIndex = 1;
      }
      for (const step of this.jsPath) {
        this.lookupStep = step;
        if (Array.isArray(step)) {
          const [methodName, ...args] = step;
          // an argument given as { $$jsPath } is the object at that path. Strings are passed as they are.
          const finalArgs = args.map(x => {
            if (!x || typeof x !== 'object' || !Array.isArray(x.$$jsPath)) return x;
            const sub = new ObjectAtPath(x.$$jsPath, this.containerOffset);
            try {
              return sub.lookup().objectAtPath;
            } finally {
              if (sub.missingShadowRoot) this.missingShadowRoot = true;
            }
          });
          // handlers for getComputedStyle/Visibility/getNodeId/getBoundingRect
          if (methodName.startsWith('__') && methodName.endsWith('__')) {
            this.hasCustomMethodLookup = true;
            const customMethods = this as unknown as Record<
              string,
              (...args: unknown[]) => unknown
            >;
            this.objectAtPath = customMethods[`${methodName.substring(2, methodName.length - 2)}`](
              ...finalArgs,
            );
          } else {
            const methodProperty = propertyName(methodName);
            this.objectAtPath = this.objectAtPath[methodProperty](...finalArgs);
          }
        } else if (typeof step === 'number') {
          this.objectAtPath = NodeTracker.getWatchedNodeWithId(step);
        } else if (typeof step === 'string') {
          const prop = propertyName(step);
          const parent = this.objectAtPath;
          this.objectAtPath = parent[prop];
          if (prop === 'shadowRoot' && this.objectAtPath === null && 'ShadowRoots' in window) {
            // maybe a closed root: ask the agent to hand it over (#40)
            this.missingShadowRoot = true;
            window.ShadowRoots.noteHost(parent, true);
          }
        } else {
          throw new Error('unknown JsPathStep');
        }
        this.nodePath.push(this.objectAtPath);
        this.lookupStepIndex += 1;
      }
    } catch (err) {
      // don't store the invalid path if we failed at a step
      this.objectAtPath = null;
      throw err;
    }

    return this;
  }

  public isFocused(): boolean {
    const element = this.closestElement;
    const root = element?.getRootNode();
    return (
      (root instanceof Document || root instanceof ShadowRoot) && root.activeElement === element
    );
  }

  public toReturnError(error: Error): IExecJsPathResult {
    const pathError = <IJsPathError>{
      error: String(error),
      pathState: {
        step: this.lookupStep,
        index: this.lookupStepIndex,
      },
    };
    return {
      value: null,
      ...(this.missingShadowRoot ? { missingShadowRoot: true } : {}),
      pathError,
    };
  }

  public getElementRect(element: Element | null | undefined): IElementRect {
    if (!element) {
      return { x: 0, y: 0, width: 0, height: 0, tag: 'node', scrollX: 0, scrollY: 0 };
    }

    const tag = element.tagName?.toLowerCase();

    const rect = geometryTarget(element).getBoundingClientRect();
    return {
      y: rect.y + this.containerOffset.y,
      x: rect.x + this.containerOffset.x,
      height: rect.height,
      width: rect.width,
      scrollX: window.scrollX ?? document.documentElement?.scrollLeft,
      scrollY: window.scrollY ?? document.documentElement?.scrollTop,
      tag,
    } as IElementRect;
  }

  public extractNodePointer(): INodePointer {
    this.nodePointer ??= ObjectAtPath.createNodePointer(this.objectAtPath);
    return this.nodePointer;
  }

  private getClientRect(includeVisibilityStatus = false): IElementRect {
    this.hasNodePointerLoad = true;
    this.nodePointer = ObjectAtPath.createNodePointer(this.objectAtPath);
    const box = this.boundingClientRect;
    box.nodeVisibility = includeVisibilityStatus ? this.getComputedVisibility() : undefined;

    return box;
  }

  private getNodeId(): number | undefined {
    if (this.objectAtPath == null) return undefined;
    return NodeTracker.watchNode(this.objectAtPath);
  }

  private setLocationProperty(name: string, value: string): void {
    const location = this.objectAtPath;
    if (!(location instanceof Location)) throw new TypeError('Expected a Location');
    switch (name) {
      case 'hash':
      case 'host':
      case 'hostname':
      case 'href':
      case 'pathname':
      case 'port':
      case 'protocol':
      case 'search':
        location[name] = value;
        break;
      default:
        throw new TypeError('Unknown Location property');
    }
  }

  private getComputedStyle(pseudoElement?: string): CSSStyleDeclaration {
    return window.getComputedStyle(this.objectAtPath, pseudoElement);
  }

  public static createNodePointer(objectAtPath: any, isNested = false): INodePointer {
    // placeholder that exec() turns into a null nodePointer
    if (!objectAtPath) return { id: null, type: 'undefined' } as unknown as INodePointer;

    const nodeId = NodeTracker.watchNode(objectAtPath);
    const state = {
      id: nodeId,
      type: objectAtPath.constructor?.name,
      preview: generateNodePreview(objectAtPath),
    } as INodePointer;

    const ids = objectAtPath instanceof HTMLElement ? [nodeId] : [];

    if (isIterableOrArray(objectAtPath)) {
      const indices: number[] = [];
      state.iterableItems = Array.from(objectAtPath, (item: any, index: number) => {
        if (Array.isArray(item) || isPojo(item) || !isCustomType(item)) return item;
        const pointer = this.createNodePointer(item, true);
        indices.push(index);
        if (item instanceof HTMLElement) ids.push(pointer.id);
        return pointer;
      });
      if (indices.length && indices.length === state.iterableItems.length) {
        state.iterableIsNodePointers = true;
      } else if (indices.length) {
        state.iterableNodePointerIndices = indices;
      }
    }

    if (!isNested && 'replayInteractions' in window) {
      // added by the interactions replay script when it runs in this page
      const replayWindow = window as unknown as {
        replayInteractions(args: { frameIdPath: string; nodeIds: (number | undefined)[] }): void;
      };
      replayWindow.replayInteractions({ frameIdPath: '', nodeIds: ids });
    }

    return state;
  }

  public static elementFromPoint(x: number, y: number, target: Element): Element | undefined {
    let container: Document | ShadowRoot | null = document;
    let element: Element | undefined;
    while (container) {
      // elementFromPoint works incorrectly in Chromium (http://crbug.com/1188919),
      // so we use elementsFromPoint instead.
      const elements: Element[] = container.elementsFromPoint(x, y);
      const innerElement: Element | undefined = elements[0];
      if (!innerElement || element === innerElement) break;
      element = innerElement;
      if (innerElement === target) break;
      container = innerElement.shadowRoot;
    }
    return element;
  }
}

// A collapsed option has no box. Measure and hit-test the same control, including
// options inside optgroups. A datalist option has no owning select.
function geometryTarget(element: Element): Element {
  return element instanceof HTMLOptionElement ? (element.closest('select') ?? element) : element;
}

function generateNodePreview(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return `#text=${node.nodeValue || ''}`;

  if (node.nodeType !== Node.ELEMENT_NODE) {
    let name = `${node.constructor.name || typeof node}`;
    if ('length' in node) {
      name += `(${(node as any).length})`;
    }
    return name;
  }
  const tag = node.nodeName.toLowerCase();
  const element = node as Element;

  let attrText = '';
  for (const attr of element.attributes) {
    const { name, value } = attr;
    if (name === 'style') continue;
    attrText += ` ${name}`;
    if (value) {
      let valueText = value;
      if (valueText.length > 50) {
        valueText = `${value.substr(0, 49)}\u2026`;
      }
      attrText += `="${valueText}"`;
    }
  }
  if (emptyElementTags.has(tag)) return `<${tag}${attrText}/>`;

  const children = element.childNodes;
  let elementHasTextChildren = false;
  if (children.length <= 5) {
    elementHasTextChildren = true;
    for (const child of children) {
      if (child.nodeType !== Node.TEXT_NODE) {
        elementHasTextChildren = false;
        break;
      }
    }
  }
  let textContent = '';
  if (elementHasTextChildren) {
    textContent = element.textContent ?? '';
    if (textContent.length > 50) {
      textContent = `${textContent.substring(0, 49)}\u2026`;
    }
  } else if (children.length) {
    textContent = '\u2026';
  }
  return `<${tag}${attrText}>${textContent}</${tag}>`;
}

const emptyElementTags = new Set([
  'area',
  'base',
  'br',
  'col',
  'command',
  'embed',
  'hr',
  'img',
  'input',
  'keygen',
  'link',
  'menuitem',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

// / JS Path Helpers //////
function isPrimitive(arg: unknown): boolean {
  const type = typeof arg;
  return arg == null || (type !== 'object' && type !== 'function');
}

function isCustomType(object: unknown): boolean {
  return !(
    object instanceof Date ||
    object instanceof ArrayBuffer ||
    object instanceof RegExp ||
    object instanceof Error ||
    object instanceof BigInt ||
    object instanceof String ||
    object instanceof Number ||
    object instanceof Boolean ||
    isPrimitive(object)
  );
}

function isPojo(obj: unknown): boolean {
  if (obj === null || typeof obj !== 'object') {
    return false;
  }
  return Object.getPrototypeOf(obj) === Object.prototype;
}

function propertyName(name: string): string | symbol {
  if (name.startsWith('Symbol.for')) {
    const symbolName = name.match(/Symbol\(([\w.]+)\)/)?.[1];
    if (symbolName) return Symbol.for(symbolName);
  }
  return name;
}

function isIterableOrArray(object: unknown): boolean {
  // don't iterate on strings
  if (!object || typeof object === 'string' || object instanceof String) return false;
  return !!(object as { [Symbol.iterator]?: unknown })[Symbol.iterator] || Array.isArray(object);
}

function round(num: number): number {
  return Math.floor(100 * num) / 100;
}
