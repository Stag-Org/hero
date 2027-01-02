import IResourceSummary from '@stag-org/hero-interfaces/IResourceSummary';
import Resolvable from '@stag-org/commons/lib/Resolvable';
import { IResourcesRecord } from '@stag-org/hero-core/models/ResourcesTable';
import SessionDb from '@stag-org/hero-core/dbs/SessionDb';
import { Protocol } from '@stag-org/unblocked-specification/agent/browser/IDevtoolsSession';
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
    resourceLookup: {
        [method_url: string]: (IResourceSummary & {
            responsePromise?: Resolvable<IResourceSummary>;
        })[];
    };
    headersFilter: (string | RegExp)[];
    ignoreJavascriptRequests: boolean;
    useResourcesOnce: boolean;
    resourceFilter: {
        hasResponse?: boolean;
        isGetOrDocument?: boolean;
    };
    waitForPendingResources: Set<Promise<any>>;
    private readonly doctypesByUrl;
    private loadResourceDetails;
    constructor(config: IMirrorNetworkConfig);
    registerDoctype(url: string, doctype: string | null): void;
    close(): void;
    mirrorNetworkRequests(request: Fetch.RequestPausedEvent): Promise<Fetch.FulfillRequestRequest>;
    addRequestedResource(resource: Omit<IResourceSummary, 'id' | 'frameId' | 'tabId' | 'type'> & Partial<Pick<IResourceSummary, 'id' | 'frameId' | 'tabId' | 'type'>>): void;
    addResource(resource: IResourceSummary): void;
    setResources(resources: (IResourceSummary | IResourcesRecord)[], loadDetails: IMirrorNetworkConfig['loadResourceDetails']): void;
    private cancelPending;
    private getMockHeaders;
    static createFromSessionDb(db: SessionDb, tabId?: number, options?: {
        hasResponse?: boolean;
        isGetOrDocument?: boolean;
    } & Partial<IMirrorNetworkConfig>): MirrorNetwork;
    static loadResourceFromDb(db: SessionDb, resourceId: number): ISessionResourceDetails;
}
export {};
