"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
function ShadowRootsStatics(staticClass) { }
let ShadowRoots = class ShadowRoots {
    static register(root) {
        if (!(root instanceof ShadowRoot))
            return;
        if (root.mode === 'closed')
            this.closedRootsByHost.set(root.host, root);
        this.checkedHosts.add(root.host);
        for (const listener of this.listeners) {
            try {
                listener(root);
            }
            catch {
                // a listener must not stop the others
            }
        }
    }
    /**
     * Tells the listeners about every open root in the document, including ones attached after their host was seen.
     */
    static registerOpenRoots() {
        const visit = (container) => {
            for (const element of container.querySelectorAll('*')) {
                const root = element.shadowRoot;
                if (!root)
                    continue;
                if (root.mode === 'open')
                    this.register(root);
                visit(root);
            }
        };
        visit(document);
    }
    static onRegistered(listener) {
        this.listeners.push(listener);
    }
    /**
     * Asks the agent to check whether this element has a closed shadow root.
     * @param host the element
     * @param always check even if this element was checked before (a JsPath needs its root now)
     */
    static noteHost(host, always = false) {
        if (!(host instanceof Element) || this.closedRootsByHost.has(host))
            return;
        if (!always && this.checkedHosts.has(host))
            return;
        this.checkedHosts.add(host);
        this.hostsToCheck.add(host);
    }
    static takeHosts() {
        for (const host of this.undefinedHosts) {
            if (host.isConnected && !host.matches(':defined'))
                continue;
            this.undefinedHosts.delete(host);
            this.hostsToCheck.add(host);
        }
        const hosts = [];
        for (const host of this.hostsToCheck) {
            if (!host.isConnected) {
                // not checked: it can be noted again when it is back in the document
                this.checkedHosts.delete(host);
                continue;
            }
            if (!host.matches(':defined'))
                this.undefinedHosts.add(host);
            hosts.push(host);
        }
        this.hostsToCheck.clear();
        return hosts;
    }
    static hasHostsToCheck() {
        return this.hostsToCheck.size > 0;
    }
    static closedRootOf(host) {
        return this.closedRootsByHost.get(host) ?? null;
    }
};
ShadowRoots.closedRootsByHost = new WeakMap();
ShadowRoots.listeners = [];
ShadowRoots.hostsToCheck = new Set();
ShadowRoots.checkedHosts = new WeakSet();
// custom elements checked before their definition loaded, whose constructor may still attach a root
ShadowRoots.undefinedHosts = new Set();
ShadowRoots = __decorate([
    ShadowRootsStatics
], ShadowRoots);
(function installShadowRootGetter() {
    const descriptor = Object.getOwnPropertyDescriptor(Element.prototype, 'shadowRoot');
    const nativeGetter = descriptor?.get;
    if (!nativeGetter)
        return;
    Object.defineProperty(Element.prototype, 'shadowRoot', {
        ...descriptor,
        get() {
            return nativeGetter.call(this) ?? ShadowRoots.closedRootOf(this);
        },
    });
})();
//# sourceMappingURL=ShadowRoots.js.map