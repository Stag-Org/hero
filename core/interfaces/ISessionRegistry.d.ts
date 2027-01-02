import SessionDb from '../dbs/SessionDb';
export default interface ISessionRegistry {
    defaultDir: string;
    ids(): Promise<string[]>;
    retain(sessionId: string, customPath?: string): Promise<SessionDb>;
    /** Release a reader acquired with retain without closing an active writer. */
    release?(db: SessionDb): Promise<void>;
    get(sessionId: string, customPath?: string): Promise<SessionDb>;
    create(sessionId: string, customPath?: string): SessionDb;
    close(sessionId: string, isDeleteRequested: boolean, customPath?: string): Promise<void>;
    shutdown(): Promise<void>;
}
