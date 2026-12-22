import Collect from '@double-agent/collect';
export interface IServerOptions {
    token?: string;
    host?: string;
    dataDir?: string;
}
export default class Server {
    private readonly activeUsersById;
    private readonly collect;
    private readonly httpServer;
    private readonly httpServerPort;
    private readonly routeMetaByRegexp;
    private readonly tokenDigest;
    private readonly host;
    private readonly dataDir;
    private realDataDir;
    private favicon;
    private readonly endpointsByRoute;
    constructor(collect: Collect, httpServerPort: number, options?: IServerOptions);
    start(): Promise<void>;
    close(): Promise<void>;
    private handleRequest;
    private routeRequest;
    private isAuthorized;
    private sendFavicon;
    private createBasicAssignment;
    private createAssignments;
    private activateAssignment;
    private downloadAssignmentProfiles;
    private downloadAll;
    private finishAssignments;
    private saveMetaFiles;
    private saveFile;
    private writeFile;
    private userPath;
    private prepareDataDir;
}
