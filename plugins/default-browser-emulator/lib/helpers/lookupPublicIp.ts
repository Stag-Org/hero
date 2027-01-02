import * as http from 'http';
import { RequestOptions } from 'http';
import * as https from 'https';
import * as url from 'url';
import IHttpSocketAgent from '@stag-org/unblocked-specification/agent/net/IHttpSocketAgent';
import IHttpSocketWrapper from '@stag-org/unblocked-specification/agent/net/IHttpSocketWrapper';
import MitmSocket from '@stag-org/unblocked-agent-mitm-socket';
import MitmSocketSession from '@stag-org/unblocked-agent-mitm-socket/lib/MitmSocketSession';
import Logger from '@stag-org/commons/lib/Logger';
import * as http2 from 'http2';

// The machine's own IP (a lookup with no proxy and no agent), by lookup service, for a while: it changes when the
// network does. A lookup through a proxy or an agent is never cached, because its exit IP can change per connection.
const machineIpCacheMs = 5 * 60e3;
const cachedMachineIpsByService = new Map<string, { ip: string; expiresAt: number }>();

const maxRedirects = 3;
// how long a proxy may take to connect to the lookup service
const proxyConnectTimeoutMs = 10e3;

type IFollowRedirect = (location: string) => Promise<string>;

const { log } = Logger(module);

export default async function lookupPublicIp(
  ipLookupServiceUrl: string = IpLookupServices.ipify,
  agent?: IHttpSocketAgent,
  proxyUrl?: string,
  signal?: AbortSignal,
): Promise<string> {
  if (!ipLookupServiceUrl.startsWith('http')) ipLookupServiceUrl = `https://${ipLookupServiceUrl}`;
  const isMachineLookup = !proxyUrl && !agent;
  const cached = isMachineLookup ? cachedMachineIpsByService.get(ipLookupServiceUrl) : undefined;
  if (cached && cached.expiresAt > Date.now()) return cached.ip;

  // some services end their answer with a newline
  const ip = (await requestIp(ipLookupServiceUrl, agent, proxyUrl, signal)).trim();
  if (isMachineLookup) cacheMachineIp(ipLookupServiceUrl, ip);
  return ip;
}

async function requestIp(
  ipLookupServiceUrl: string,
  agent?: IHttpSocketAgent,
  proxyUrl?: string,
  signal?: AbortSignal,
  redirects = 0,
): Promise<string> {
  if (proxyUrl && proxyUrl.startsWith('http')) {
    // require https for lookup services over http proxies
    ipLookupServiceUrl = ipLookupServiceUrl.replace(/^http:\/\//, 'https://');
  }
  // each redirect gets its own connection: it can lead to another host, port or protocol
  const followRedirect: IFollowRedirect = async location => {
    if (redirects >= maxRedirects) throw new Error('Too many lookup redirects');
    const redirectUrl = new URL(location, ipLookupServiceUrl).href;
    return requestIp(redirectUrl, agent, proxyUrl, signal, redirects + 1);
  };
  const parseLookupServiceUrl = parse(ipLookupServiceUrl);
  const port = parseLookupServiceUrl.port ?? (ipLookupServiceUrl.startsWith('https') ? 443 : 80);

  const requestOptions: http.RequestOptions = {
    method: 'GET',
    signal,
  };
  // hostname, not host: host includes the port of a lookup service url that has one
  const hostname = parseLookupServiceUrl.hostname;
  if (!hostname) throw new Error(`Not an IP lookup service URL: ${ipLookupServiceUrl}`);
  let socketWrapper: IHttpSocketWrapper | undefined;
  const socketOptions = {
    host: hostname,
    port: String(port),
    servername: hostname,
    keepAlive: false,
    isSsl: ipLookupServiceUrl.startsWith('https'),
    proxyUrl,
  };

  // create a temp agent if not using a MITM
  if (proxyUrl && !agent) {
    const session = new MitmSocketSession(log, {
      // set it: the connect binary doesn't verify certificates when it's left out
      rejectUnauthorized: true,
    });
    const mitmSocket = new MitmSocket(`session${ipLookupServiceUrl}`, log, socketOptions);
    // the connect process only serves this lookup. A failed connect closes the socket too.
    mitmSocket.once('close', () => session.close());
    await mitmSocket.connect(session, proxyConnectTimeoutMs);
    socketWrapper = mitmSocket;
  }

  if (agent) {
    socketWrapper = await agent.createSocketConnection(socketOptions);
  }

  if (signal?.aborted) {
    socketWrapper?.close();
    signal.throwIfAborted();
  }
  if (socketWrapper?.isHttp2()) {
    const wrapper = socketWrapper;
    const socket = requireSocket(wrapper);
    const h2Client = http2.connect(`https://${parseLookupServiceUrl.host}`, {
      createConnection: () => socket,
    });
    try {
      return await http2Get(parseLookupServiceUrl.path ?? '/', h2Client, signal, followRedirect);
    } finally {
      h2Client.close();
      wrapper.close();
    }
  }

  try {
    if (socketWrapper) {
      const socket = requireSocket(socketWrapper);
      requestOptions.createConnection = () => socket;
      // no agent: the request uses createConnection (null and undefined do the same here)
      requestOptions.agent = undefined;
    }

    return await httpGet(ipLookupServiceUrl, requestOptions, followRedirect);
  } finally {
    if (socketWrapper) socketWrapper.close();
  }
}

export function httpGet(
  requestUrl: string,
  requestOptions: RequestOptions,
  followRedirect: IFollowRedirect,
): Promise<string> {
  const httpModule = requestUrl.startsWith('https') ? https : http;

  return new Promise<string>((resolve, reject) => {
    const request = httpModule.request(requestUrl, requestOptions, res => {
      const statusCode = res.statusCode ?? 0;
      if (statusCode >= 300 && statusCode < 400 && res.headers.location) {
        res.resume();
        resolve(followRedirect(res.headers.location));
        return;
      }

      if (statusCode < 200 || statusCode >= 300) {
        res.resume();
        reject(new Error(`IP lookup returned HTTP ${statusCode}`));
        return;
      }
      res.on('error', reject);
      res.setEncoding('utf8');
      let result = '';
      res.on('data', chunk => {
        result += chunk;
      });
      res.on('end', () => resolve(result));
    });
    const timer = setTimeout(() => request.destroy(new Error('Lookup timed out')), 15000);
    request.once('close', () => clearTimeout(timer));
    request.on('error', reject);
    request.end();
  });
}

export async function http2Get(
  path: string,
  h2Client: http2.ClientHttp2Session,
  signal: AbortSignal | undefined,
  followRedirect: IFollowRedirect,
): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    h2Client.on('error', reject);
    const res = h2Client.request({ ':path': path }, { signal });
    const timer = setTimeout(() => {
      reject(new Error('Lookup timed out'));
      h2Client.destroy();
    }, 15000);
    res.once('close', () => clearTimeout(timer));
    res.on('error', reject);
    res.once('response', headers => {
      const status = headers[':status'] ?? 0;
      if (status >= 300 && status < 400 && headers.location) {
        resolve(followRedirect(headers.location));
        return;
      }
      if (status < 200 || status >= 300) reject(new Error(`IP lookup returned HTTP ${status}`));
    });
    res.on('aborted', () => reject(new Error('Lookup aborted')));
    let result = '';
    res.setEncoding('utf8');
    res.on('data', chunk => {
      result += chunk;
    });
    res.on('end', () => resolve(result));
  });
}

const parsedLookupServicesByUrl = new Map<string, RequestOptions>();
function parse(requestUrl: string): RequestOptions {
  let options: RequestOptions | undefined = parsedLookupServicesByUrl.get(requestUrl);
  if (!options) {
    const parsed = url.parse(requestUrl);
    parsed.port ||= requestUrl.startsWith('https') ? '443' : '80';
    options = parsed;
    parsedLookupServicesByUrl.set(requestUrl, options);
  }
  return options;
}

function cacheMachineIp(ipLookupServiceUrl: string, ip: string): void {
  cachedMachineIpsByService.set(ipLookupServiceUrl, {
    ip,
    expiresAt: Date.now() + machineIpCacheMs,
  });
}

function requireSocket(wrapper: IHttpSocketWrapper): NonNullable<IHttpSocketWrapper['socket']> {
  // a socket made without a connection (a proxy and no agent) has none, and the request would hang
  if (!wrapper.socket) throw new Error('The IP lookup socket is not connected');
  return wrapper.socket;
}

export const IpLookupServices = {
  ipify: 'api.ipify.org',
  icanhazip: 'icanhazip.com', // warn: using cloudflare as of 11/19/21
  aws: 'checkip.amazonaws.com',
  identMe: 'ident.me',
  ifconfigMe: 'ifconfig.me/ip',
  ipecho: 'ipecho.net/plain',
  ipinfo: 'ipinfo.io/ip',
  opendns: 'diagnostic.opendns.com/myip',
};
