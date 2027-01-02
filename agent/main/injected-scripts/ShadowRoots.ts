// have to add an import to use global define
import {} from '@stag-org/unblocked-specification/agent/browser/IWindowOffset';

/**
 * Lets the agent's isolated world reach shadow roots the page created as closed, without changing anything in the
 * page's own world (#40).
 *
 * Page code calls the page's own Element.prototype.attachShadow, so Hero never sees the call. A closed root is
 * invisible to every script, this world's included. When Hero's scripts need one (a JsPath reads `shadowRoot` and gets
 * null, or the DOM recorder meets a custom element), they note the host here. The agent then asks Chrome over the
 * DevTools protocol whether the host has a closed root, resolves the root into this world and registers it.
 *
 * This world has its own copies of every prototype, so replacing the shadowRoot getter here is invisible to the page:
 * page code still sees null for a closed root, while Hero's scripts read it like an open one.
 */
interface IStaticShadowRoots {
  register(root: ShadowRoot): void;
  registerOpenRoots(): void;
  onRegistered(listener: (root: ShadowRoot) => void): void;
  noteHost(host: Element, always?: boolean): void;
  takeHosts(): Element[];
  hasHostsToCheck(): boolean;
}

declare global {
  interface Window {
    ShadowRoots: IStaticShadowRoots;
  }
  let ShadowRoots: IStaticShadowRoots;
}

function ShadowRootsStatics(staticClass: IStaticShadowRoots) {}

@ShadowRootsStatics
class ShadowRoots {
  private static closedRootsByHost = new WeakMap<Element, ShadowRoot>();
  private static listeners: ((root: ShadowRoot) => void)[] = [];
  private static hostsToCheck = new Set<Element>();
  private static checkedHosts = new WeakSet<Element>();
  // custom elements checked before their definition loaded, whose constructor may still attach a root
  private static undefinedHosts = new Set<Element>();

  public static register(root: ShadowRoot): void {
    if (!(root instanceof ShadowRoot)) return;
    if (root.mode === 'closed') this.closedRootsByHost.set(root.host, root);
    this.checkedHosts.add(root.host);
    for (const listener of this.listeners) {
      try {
        listener(root);
      } catch {
        // a listener must not stop the others
      }
    }
  }

  /**
   * Tells the listeners about every open root in the document, including ones attached after their host was seen.
   */
  public static registerOpenRoots(): void {
    const visit = (container: Document | ShadowRoot): void => {
      for (const element of container.querySelectorAll('*')) {
        const root = element.shadowRoot;
        if (!root) continue;
        if (root.mode === 'open') this.register(root);
        visit(root);
      }
    };
    visit(document);
  }

  public static onRegistered(listener: (root: ShadowRoot) => void): void {
    this.listeners.push(listener);
  }

  /**
   * Asks the agent to check whether this element has a closed shadow root.
   * @param host the element
   * @param always check even if this element was checked before (a JsPath needs its root now)
   */
  public static noteHost(host: Element, always = false): void {
    if (!(host instanceof Element) || this.closedRootsByHost.has(host)) return;
    if (!always && this.checkedHosts.has(host)) return;
    this.checkedHosts.add(host);
    this.hostsToCheck.add(host);
  }

  public static takeHosts(): Element[] {
    for (const host of this.undefinedHosts) {
      if (host.isConnected && !host.matches(':defined')) continue;
      this.undefinedHosts.delete(host);
      this.hostsToCheck.add(host);
    }
    const hosts: Element[] = [];
    for (const host of this.hostsToCheck) {
      if (!host.isConnected) {
        // not checked: it can be noted again when it is back in the document
        this.checkedHosts.delete(host);
        continue;
      }
      if (!host.matches(':defined')) this.undefinedHosts.add(host);
      hosts.push(host);
    }
    this.hostsToCheck.clear();
    return hosts;
  }

  public static hasHostsToCheck(): boolean {
    return this.hostsToCheck.size > 0;
  }

  public static closedRootOf(host: Element): ShadowRoot | null {
    return this.closedRootsByHost.get(host) ?? null;
  }
}

(function installShadowRootGetter(): void {
  const descriptor = Object.getOwnPropertyDescriptor(Element.prototype, 'shadowRoot');
  const nativeGetter = descriptor?.get;
  if (!nativeGetter) return;
  Object.defineProperty(Element.prototype, 'shadowRoot', {
    ...descriptor,
    get(this: Element) {
      return nativeGetter.call(this) ?? ShadowRoots.closedRootOf(this);
    },
  });
})();
