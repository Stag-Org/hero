import Plugin from '@double-agent/collect/lib/Plugin';
import IRequestContext from '@double-agent/collect/interfaces/IRequestContext';
import { IHttp2Connection } from '@double-agent/collect/servers/Http2Server';
export default class Http2SessionPlugin extends Plugin {
    initialize(): void;
    load(ctx: IRequestContext): Promise<void>;
    wait(ctx: IRequestContext): Promise<void>;
    private saveSessions;
}
/**
 * Whether a connection carried requests for this collect session. Compares whole session ids: a substring match
 * let session "1" claim the connections of sessions "10" to "19" (#227).
 */
export declare function isConnectionForSession(connection: IHttp2Connection, sessionId: string): boolean;
