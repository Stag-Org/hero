import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import type Frame from './Frame';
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
export default class ShadowRootTracker {
    private readonly logger;
    private readonly checksByFrame;
    private readonly registeredByFrame;
    private checkCount;
    constructor(logger: IBoundLog);
    /**
     * Checks the elements the frame's isolated world noted. Resolves with the number of closed roots registered since
     * this call, including by a check that was already running: it may have taken the elements this caller noted.
     */
    checkHosts(frame: Frame): Promise<number>;
    close(): void;
    private runCheck;
    /**
     * The frame's isolated world for its current document. Asked here rather than through the frame's cached id, so a
     * check that races a navigation can't leave the frame holding the previous document's context.
     */
    private getIsolatedContextId;
    private isIgnorable;
}
