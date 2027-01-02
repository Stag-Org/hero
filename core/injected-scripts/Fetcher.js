"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
class Fetcher {
    static decode(init, binary) {
        if (!binary)
            return init;
        const body = Uint8Array.from(atob(init?.body), char => char.charCodeAt(0));
        return { ...init, body };
    }
    static createRequest(input, init, binary) {
        let requestOrUrl = input;
        if (typeof input === 'number') {
            requestOrUrl = NodeTracker.getWatchedNodeWithId(input);
        }
        const request = new Request(requestOrUrl, Fetcher.decode(init, binary));
        const nodeId = NodeTracker.watchNode(request);
        if (nodeId === undefined)
            throw new Error('Hero could not track this Request.');
        return {
            id: nodeId,
            type: 'Request',
        };
    }
    static async fetch(input, init, binary) {
        let requestOrUrl = input;
        if (typeof input === 'number') {
            requestOrUrl = NodeTracker.getWatchedNodeWithId(input);
        }
        const response = await fetch(requestOrUrl, Fetcher.decode(init, binary));
        const nodeId = NodeTracker.watchNode(response);
        if (nodeId === undefined)
            throw new Error('Hero could not track this Response.');
        return {
            id: nodeId,
            type: response.constructor.name,
        };
    }
}
//# sourceMappingURL=Fetcher.js.map