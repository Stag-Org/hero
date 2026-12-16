export default interface ISessionMeta {
    tabId?: number;
    frameId?: number;
    sessionId: string;
}
/** The meta of a tab (or one of its frames): core always sends both ids for these. */
export interface ITabSessionMeta extends ISessionMeta {
    tabId: number;
    frameId: number;
}
