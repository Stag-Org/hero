import MitmSocket from '@stag-org/unblocked-agent-mitm-socket';
import { IBrowserResourceRequest } from '@stag-org/unblocked-specification/agent/browser/IBrowserNetworkEvents';
import IHttpHeaders from '@stag-org/unblocked-specification/agent/net/IHttpHeaders';
import OriginType from '@stag-org/unblocked-specification/agent/net/OriginType';
import * as http from 'http';
import * as http2 from 'http2';
import { URL } from 'url';
import { IRequestSessionResponseEvent } from '../handlers/RequestSession';
import IMitmRequestContext, { IMitmRequestStart } from '../interfaces/IMitmRequestContext';
import HttpResponseCache from './HttpResponseCache';
export default class MitmRequestContext {
    private static contextIdCounter;
    static createFromResourceRequest(resourceLoadDetails: IBrowserResourceRequest): IMitmRequestContext;
    static create(params: IMitmRequestStart & {
        isUpgrade: boolean;
    }, responseCache: HttpResponseCache | null): IMitmRequestContext;
    /**
     * A request that Hero sends itself, with no browser behind it (see DirectHttpRequest). It goes through the same
     * hooks, connection pool and sockets as a browser request.
     */
    static createDirect(params: Pick<IMitmRequestContext, 'requestSession' | 'url' | 'method' | 'requestHeaders' | 'resourceType' | 'originType' | 'hasUserGesture' | 'isUserNavigation' | 'documentUrl' | 'isFromRedirect' | 'previousUrl' | 'connectTimeoutMillis'>): IMitmRequestContext;
    static createFromHttp2Push(parentContext: IMitmRequestContext, rawHeaders: string[]): IMitmRequestContext;
    /**
     * Fields of the request and response are unset until that step happens (eg, no response yet when the request is
     * emitted), so the emitted shapes carry undefined values.
     */
    static toEmittedResource(ctx: IMitmRequestContext): IRequestSessionResponseEvent;
    static assignMitmSocket(ctx: IMitmRequestContext, mitmSocket: MitmSocket): void;
    static getOriginType(url: URL, headers: IHttpHeaders): OriginType;
    static readHttp1Response(ctx: IMitmRequestContext, response: http.IncomingMessage): void;
    static readHttp2Response(ctx: IMitmRequestContext, response: http2.ClientHttp2Stream, statusCode: number, rawHeaders: string[]): void;
    private static nextId;
}
