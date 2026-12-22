import Plugin from '@double-agent/collect/lib/Plugin';
import IRequestContext from '@double-agent/collect/interfaces/IRequestContext';
export default class HttpHeadersPlugin extends Plugin {
    initialize(): void;
    private readonly requestCountBySessionPath;
    closeServersForSession(sessionId: string): Promise<void>;
    saveAndSendRequestType(ctx: IRequestContext): void;
    private saveAfterFirst;
    private saveFormTarget;
    private sendHtml;
    sendDocument(ctx: IRequestContext): void;
    savePreflightHeaders(ctx: IRequestContext): void;
    saveHeadersAndSendAsset(ctx: IRequestContext): void;
}
