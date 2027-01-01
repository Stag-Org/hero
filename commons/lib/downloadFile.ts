import { pipeline } from 'stream';
import * as http from 'http';
import { HttpsProxyAgent } from 'https-proxy-agent';
import * as https from 'https';
import { RequestOptions } from 'https';
import { parse } from 'url';
import { createWriteStream } from 'fs';
import { createPromise } from './utils';
import { getProxyForUrl } from './getProxyForUrl';

export default function downloadFile(
  url: string,
  destinationPath: string,
  progressCallback?: (downloadedBytes: number, totalBytes: number) => void,
): Promise<void> {
  const downloaderPromise = createPromise<void>();
  let downloadedBytes = 0;
  let totalBytes = 0;

  const request = httpGet(url, response => {
    if (response.statusCode !== 200) {
      const error = new Error(
        `Download failed: server returned code ${response.statusCode}. URL: ${url}`,
      );
      // consume response data to free up memory
      response.resume();
      downloaderPromise.reject(error);
      return;
    }
    const file = createWriteStream(destinationPath);
    pipeline(response, file, error => {
      if (error) downloaderPromise.reject(error);
      else downloaderPromise.resolve();
    });
    totalBytes = parseInt(response.headers['content-length'] ?? '', 10);
    if (progressCallback) response.on('data', onData);
  });
  request.once('error', downloaderPromise.reject);
  return downloaderPromise.promise;

  function onData(chunk: Buffer | string): void {
    downloadedBytes += Buffer.byteLength(chunk);
    progressCallback?.(downloadedBytes, totalBytes);
  }
}

export function httpGet(
  url: string,
  response: (x: http.IncomingMessage) => void,
): http.ClientRequest {
  return follow(url, 0);

  function follow(current: string, redirects: number): http.ClientRequest {
    const options = getRequestOptionsWithProxy(current);
    const httpModule = options.protocol === 'https:' ? https : http;

    const request = httpModule.request(options, (res: http.IncomingMessage): void => {
      const statusCode = res.statusCode ?? 0;
      if (statusCode >= 300 && statusCode < 400 && res.headers.location) {
        res.resume();
        let next: http.ClientRequest;
        try {
          if (redirects >= 20) throw new Error('Too many download redirects');
          const location = new URL(res.headers.location, current);
          next = follow(location.href, redirects + 1);
        } catch (error) {
          request.emit('error', error);
          return;
        }
        next.once('error', error => request.emit('error', error));
      } else {
        response(res);
      }
    });
    request.end();
    return request;
  }
}

function getRequestOptionsWithProxy(url: string): RequestOptions {
  const urlParsed = parse(url);

  const options: https.RequestOptions = {
    ...urlParsed,
    method: 'GET',
  };

  const proxyURL = getProxyForUrl(url);
  if (proxyURL) {
    if (url.startsWith('http:')) {
      const headers: Record<string, string> = { Host: new URL(url).host };
      if (proxyURL.username || proxyURL.password) {
        const user = decodeURIComponent(proxyURL.username);
        const password = decodeURIComponent(proxyURL.password);
        headers['Proxy-Authorization'] =
          'Basic ' + Buffer.from(user + ':' + password).toString('base64');
      }
      return {
        protocol: proxyURL.protocol,
        headers,
        path: urlParsed.href,
        host: proxyURL.hostname,
        port: proxyURL.port,
      };
    }
    // the proxy tunnels the connection: the server's certificate is verified as without a proxy
    options.agent = new HttpsProxyAgent(proxyURL);
  }
  return options;
}
