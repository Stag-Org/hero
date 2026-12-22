import * as http2 from 'http2';
import IServerContext from '../interfaces/IServerContext';
import BaseServer from './BaseServer';
import { IRoutesByPath } from '../lib/Plugin';
export interface IHttp2SessionActivity {
    type: string;
    data?: any;
}
export interface IHttp2Connection {
    session: http2.ServerHttp2Session;
    id: string;
    activity: IHttp2SessionActivity[];
    sessionIds: Set<string>;
    isClosed?: boolean;
}
export default class Http2Server extends BaseServer {
    sessions: IHttp2Connection[];
    private http2Server;
    private connectingFrameTap;
    private sessionTracker;
    constructor(port: number, routesByPath: IRoutesByPath);
    start(context: IServerContext): Promise<this>;
    stop(): Promise<any>;
    private addSessionId;
    private removeClosedConnections;
    private tapHttp2Connections;
}
