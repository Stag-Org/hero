import { INodePointer } from '@stag-org/js-path';

class Fetcher {
  private static decode(init?: RequestInit, binary?: boolean): RequestInit | undefined {
    if (!binary) return init;
    const body = Uint8Array.from(atob(init?.body as string), char => char.charCodeAt(0));
    return { ...init, body };
  }

  public static createRequest(
    input: string | number,
    init?: RequestInit,
    binary?: boolean,
  ): INodePointer {
    let requestOrUrl = input as string | Request;
    if (typeof input === 'number') {
      requestOrUrl = NodeTracker.getWatchedNodeWithId(input) as any;
    }
    const request = new Request(requestOrUrl, Fetcher.decode(init, binary));
    const nodeId = NodeTracker.watchNode(request as any);
    if (nodeId === undefined) throw new Error('Hero could not track this Request.');
    return {
      id: nodeId,
      type: 'Request',
    };
  }

  public static async fetch(
    input: string | number,
    init?: RequestInit,
    binary?: boolean,
  ): Promise<INodePointer> {
    let requestOrUrl = input as string | Request;
    if (typeof input === 'number') {
      requestOrUrl = NodeTracker.getWatchedNodeWithId(input) as any;
    }

    const response = await fetch(requestOrUrl, Fetcher.decode(init, binary));
    const nodeId = NodeTracker.watchNode(response as any);
    if (nodeId === undefined) throw new Error('Hero could not track this Response.');
    return {
      id: nodeId,
      type: response.constructor.name,
    };
  }
}
