import IResourceSummary from '@stag-org/hero-interfaces/IResourceSummary';
import { decompressBuffer } from '@stag-org/commons/lib/bufferUtils';
import { bindFunctions } from '@stag-org/commons/lib/utils';
import Resolvable from '@stag-org/commons/lib/Resolvable';
import ResourcesTable, { IResourcesRecord } from '@stag-org/hero-core/models/ResourcesTable';
import SessionDb from '@stag-org/hero-core/dbs/SessionDb';
import { Protocol } from '@stag-org/unblocked-specification/agent/browser/IDevtoolsSession';
import { CanceledPromiseError } from '@stag-org/commons/interfaces/IPendingWaitEvent';
import IHttpHeaders from '@stag-org/unblocked-specification/agent/net/IHttpHeaders';
import Fetch = Protocol.Fetch;

export interface ISessionResourceDetails {
  body: Buffer | null | undefined;
  headers: IHttpHeaders;
  statusCode: number;
}

interface IMirrorNetworkConfig {
  headersFilter?: (string | RegExp)[];
  ignoreJavascriptRequests?: boolean;
  useResourcesOnce?: boolean;
  loadResourceDetails: (id: number) => Promise<ISessionResourceDetails> | ISessionResourceDetails;
}

export default class MirrorNetwork {
  public resourceLookup: {
    [method_url: string]: (IResourceSummary & { responsePromise?: Resolvable<IResourceSummary> })[];
  } = {};

  public headersFilter: (string | RegExp)[];
  public ignoreJavascriptRequests: boolean;
  public useResourcesOnce: boolean;
  public resourceFilter: { hasResponse?: boolean; isGetOrDocument?: boolean } = {};

  public waitForPendingResources = new Set<Promise<any>>();

  private readonly doctypesByUrl: { [url: string]: string | null } = {};
  private loadResourceDetails: IMirrorNetworkConfig['loadResourceDetails'] | null;

  constructor(config: IMirrorNetworkConfig) {
    this.headersFilter = config.headersFilter ?? [];
    this.ignoreJavascriptRequests = config.ignoreJavascriptRequests ?? false;
    this.useResourcesOnce = config.useResourcesOnce ?? false;
    this.loadResourceDetails = config.loadResourceDetails;
    bindFunctions(this);
  }

  public registerDoctype(url: string, doctype: string | null): void {
    this.doctypesByUrl[url.split('#', 1)[0]] = doctype;
  }

  public close(): void {
    this.cancelPending('Closing mirror network');
    this.loadResourceDetails = null;
  }

  public async mirrorNetworkRequests(
    request: Fetch.RequestPausedEvent,
  ): Promise<Fetch.FulfillRequestRequest> {
    const { url, method } = request.request;
    if (request.resourceType === 'Document' || url === 'about:blank') {
      let doctype = this.doctypesByUrl[url.split('#', 1)[0]] ?? '';
      // only a plain doctype goes ahead of the mirror markup
      if (!/^<!DOCTYPE [^<>]*>$/i.test(doctype)) doctype = '';
      return {
        requestId: request.requestId,
        responseCode: 200,
        responseHeaders: [
          { name: 'Content-Type', value: 'text/html; charset=utf-8' },
          {
            // Hero's replay scripts are injected through devtools, so no page script may run
            name: 'Content-Security-Policy',
            value: "script-src 'none'; connect-src 'self'",
          },
          { name: 'Access-Control-Allow-Origin', value: '*' },
        ],
        body: Buffer.from(`${doctype}<html><head></head><body></body></html>`).toString('base64'),
      };
    }

    const key = `${method}_${url}`;
    const matches = this.resourceLookup[key];
    if (!matches?.length) {
      return {
        requestId: request.requestId,
        responseCode: 404,
        body: Buffer.from(`Not Found`).toString('base64'),
      };
    }

    let match = matches[0];
    if (!match.hasResponse && match.responsePromise) {
      const responsePromise = match.responsePromise.promise;
      this.waitForPendingResources.add(responsePromise);
      try {
        match = await responsePromise;
      } finally {
        this.waitForPendingResources.delete(responsePromise);
      }
    }

    if (this.useResourcesOnce) {
      matches.shift();
    }

    // read the resource being answered: with useResourcesOnce, matches[0] is now the next one, or
    // nothing after the last (#203)
    const contentType = match.contentType ?? '';
    if (
      this.ignoreJavascriptRequests &&
      (request.resourceType === 'Script' ||
        contentType.includes('json') ||
        contentType.includes('javascript'))
    ) {
      return {
        requestId: request.requestId,
        responseCode: 200,
        responseHeaders: [{ name: 'Content-Type', value: contentType }],
        body: '',
      };
    }

    if (!this.loadResourceDetails) throw new Error('This MirrorNetwork is closed.');
    let resource: ISessionResourceDetails;
    try {
      resource = await this.loadResourceDetails(match.id);
      if (resource?.statusCode == null)
        return { requestId: request.requestId, responseCode: 404, body: '' };
    } catch {
      return { requestId: request.requestId, responseCode: 504, body: '' };
    }
    const { headers, contentEncoding, isJavascript } = this.getMockHeaders(resource);
    if (this.ignoreJavascriptRequests && isJavascript) {
      return {
        requestId: request.requestId,
        responseCode: 200,
        responseHeaders: [{ name: 'Content-Type', value: contentType }],
        body: '',
      };
    }
    let body = resource.body;

    // Chrome Devtools has an upstream issue that gzipped responses don't work, so we have to do it.. :(
    // https://bugs.chromium.org/p/chromium/issues/detail?id=1138839
    if (contentEncoding) {
      body = await decompressBuffer(resource.body, contentEncoding);
    }
    return {
      requestId: request.requestId,
      body: body?.toString('base64') ?? '',
      responseHeaders: headers,
      responseCode: resource.statusCode,
    };
  }

  public addRequestedResource(
    resource: Omit<IResourceSummary, 'id' | 'frameId' | 'tabId' | 'type'> &
      Partial<Pick<IResourceSummary, 'id' | 'frameId' | 'tabId' | 'type'>>,
  ): void {
    const key = `${resource.method}_${resource.url}`;
    if (this.resourceLookup[key]?.length) return;

    // A placeholder until the response arrives: it has no response (hasResponse is false), so
    // readers wait for responsePromise and use the real resource it resolves with.
    const placeholder = resource as IResourceSummary & {
      responsePromise?: Resolvable<IResourceSummary>;
    };
    placeholder.responsePromise = new Resolvable();
    this.resourceLookup[key] = [placeholder];
  }

  public addResource(resource: IResourceSummary): void {
    const key = `${resource.method}_${resource.url}`;

    if (this.resourceFilter) {
      if (this.resourceFilter.hasResponse && !resource.hasResponse) {
        return;
      }
      if (
        this.resourceFilter.isGetOrDocument &&
        !(resource.type === 'Document' || resource.method === 'GET')
      ) {
        return;
      }
    }

    if (!this.resourceLookup[key]?.length) {
      this.resourceLookup[key] = [resource];
    } else {
      const pendingResolutionIdx = this.resourceLookup[key].findIndex(
        x => !!x.responsePromise && !x.responsePromise.isResolved,
      );
      if (pendingResolutionIdx >= 0) {
        this.resourceLookup[key][pendingResolutionIdx].responsePromise?.resolve(resource);
        this.resourceLookup[key][pendingResolutionIdx] = resource;
      } else {
        this.resourceLookup[key].push(resource);
      }
    }
  }

  public setResources(
    resources: (IResourceSummary | IResourcesRecord)[],
    loadDetails: IMirrorNetworkConfig['loadResourceDetails'],
  ): void {
    this.cancelPending('Replacing resources');
    this.loadResourceDetails = loadDetails;
    for (let resource of resources) {
      if (!(resource as IResourceSummary).method) {
        resource = ResourcesTable.toResourceSummary(resource as IResourcesRecord);
      }
      this.addResource(resource as IResourceSummary);
    }
  }

  private cancelPending(reason: string): void {
    for (const resourceSet of Object.values(this.resourceLookup)) {
      for (const resource of resourceSet) {
        if (resource.responsePromise && !resource.responsePromise.isResolved)
          resource.responsePromise.reject(new CanceledPromiseError(reason), true);
      }
    }
    this.resourceLookup = {};
  }

  private getMockHeaders(resource: ISessionResourceDetails): {
    isJavascript: boolean;
    hasChunkedTransfer: boolean;
    contentEncoding: string | undefined;
    headers: { name: string; value: string }[];
  } {
    const headers: { name: string; value: string }[] = [];
    let isJavascript = false;
    let contentEncoding: string | undefined;
    let hasChunkedTransfer = false;

    for (const [key, header] of Object.entries(resource.headers)) {
      const name = key.toLowerCase();

      if (name === 'content-encoding') {
        contentEncoding = header as string;
        continue;
      }

      if (name === 'transfer-encoding' && header === 'chunked') {
        // node has stripped this out by the time we have the body
        hasChunkedTransfer = true;
        continue;
      }

      if (name === 'content-type' && header.includes('javascript')) {
        isJavascript = true;
      }
      if (
        this.headersFilter.some(entry =>
          typeof entry === 'string' ? name === entry.toLowerCase() : name.match(entry),
        )
      )
        continue;

      if (Array.isArray(header)) {
        for (const value of header) {
          headers.push({ name, value });
        }
      } else {
        headers.push({ name, value: header });
      }
    }
    return { headers, isJavascript, contentEncoding, hasChunkedTransfer };
  }

  public static createFromSessionDb(
    db: SessionDb,
    tabId?: number,
    options: {
      hasResponse?: boolean;
      isGetOrDocument?: boolean;
    } & Partial<IMirrorNetworkConfig> = {
      hasResponse: true,
      isGetOrDocument: true,
    },
  ): MirrorNetwork {
    options.loadResourceDetails ??= MirrorNetwork.loadResourceFromDb.bind(this, db);
    const network = new MirrorNetwork(options as IMirrorNetworkConfig);

    const resources = db.resources.filter(options).filter(x => {
      if (tabId) return x.tabId === tabId;
      return true;
    });
    network.resourceFilter = options;
    network.setResources(resources, options.loadResourceDetails);
    return network;
  }

  public static loadResourceFromDb(db: SessionDb, resourceId: number): ISessionResourceDetails {
    const resource = db.resources.getResponse(resourceId);
    // sqlite gives null for a missing status
    if (resource?.statusCode == null) {
      throw new Error(`The session has no stored response for resource ${resourceId}.`);
    }
    const headers = JSON.parse(resource.responseHeaders ?? '{}');
    return {
      statusCode: resource.statusCode,
      headers,
      body: resource.responseData,
    };
  }
}
