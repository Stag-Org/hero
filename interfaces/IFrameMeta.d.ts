export default interface IFrameMeta {
    id: number;
    tabId: number;
    /** missing for a main frame */
    parentFrameId?: number;
    securityOrigin: string;
    url: string;
    name: string;
}
