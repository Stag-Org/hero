import { RequestOptions } from 'http';
import IHttpSocketAgent from '@stag-org/unblocked-specification/agent/net/IHttpSocketAgent';
import * as http2 from 'http2';
type IFollowRedirect = (location: string) => Promise<string>;
export default function lookupPublicIp(ipLookupServiceUrl?: string, agent?: IHttpSocketAgent, proxyUrl?: string, signal?: AbortSignal): Promise<string>;
export declare function httpGet(requestUrl: string, requestOptions: RequestOptions, followRedirect: IFollowRedirect): Promise<string>;
export declare function http2Get(path: string, h2Client: http2.ClientHttp2Session, signal: AbortSignal | undefined, followRedirect: IFollowRedirect): Promise<string>;
export declare const IpLookupServices: {
    ipify: string;
    icanhazip: string;
    aws: string;
    identMe: string;
    ifconfigMe: string;
    ipecho: string;
    ipinfo: string;
    opendns: string;
};
export {};
