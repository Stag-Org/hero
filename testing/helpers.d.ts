import * as http from 'http';
import { RequestListener } from 'http';
import * as https from 'https';
import Koa from 'koa';
import KoaRouter from '@koa/router';
import KoaMulter from '@koa/multer';
import * as http2 from 'http2';
import * as stream from 'stream';
import { Session, Tab } from '@stag-org/hero-core';
import ISessionCreateOptions from '@stag-org/hero-interfaces/ISessionCreateOptions';
import { IJsPath } from '@stag-org/js-path';
import FrameEnvironment from '@stag-org/hero-core/lib/FrameEnvironment';
export declare const needsClosing: {
    close: () => Promise<any> | void;
    onlyCloseOnFinal?: boolean;
}[];
export interface ITestKoaServer extends KoaRouter {
    close: () => void;
    server: http.Server;
    koa: Koa;
    isClosing?: boolean;
    onlyCloseOnFinal?: boolean;
    baseHost: string;
    baseUrl: string;
    upload: KoaMulter.Instance;
}
export interface ITestHttpServer<T> {
    isClosing: boolean;
    onlyCloseOnFinal: boolean;
    url: string;
    port: number;
    baseUrl: string;
    close: () => Promise<any>;
    on: (eventName: string, fn: (...args: any[]) => void) => any;
    server: T;
}
export declare function runKoaServer(onlyCloseOnFinal?: boolean): Promise<ITestKoaServer>;
export declare function sslCerts(): {
    key: Buffer;
    cert: Buffer;
};
export declare function runHttpsServer(handler: RequestListener, onlyCloseOnFinal?: boolean): Promise<ITestHttpServer<https.Server>>;
export declare function runHttpServer(params?: {
    onRequest?: (url: string, method: string, headers: http.IncomingHttpHeaders) => void;
    onPost?: (body: string) => void;
    addToResponse?: (response: http.ServerResponse) => void;
    onlyCloseOnFinal?: boolean;
}): Promise<ITestHttpServer<http.Server>>;
export declare function runHttp2Server(handler: (request: http2.Http2ServerRequest, response: http2.Http2ServerResponse) => void): Promise<ITestHttpServer<http2.Http2SecureServer>>;
export declare function waitForElement(jsPath: IJsPath, frame: FrameEnvironment): Promise<void>;
export declare function getLogo(): Buffer;
export declare function readableToBuffer(res: stream.Readable): Promise<Buffer>;
export declare function afterEach(): Promise<void>;
export declare function afterAll(): Promise<void>;
export { isLocalProxyRequest } from '@stag-org/unblocked-agent-testing/proxyRequests';
export declare function onClose(closeFn: (() => Promise<any>) | (() => any), onlyCloseOnFinal?: boolean): void;
export declare function createSession(options?: ISessionCreateOptions): Promise<{
    session: Session;
    tab: Tab;
}>;
