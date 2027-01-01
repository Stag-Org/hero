import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';
import '@stag-org/commons/lib/SourceMapSupport';
import TypeSerializer from '@stag-org/commons/lib/TypeSerializer';
import { IncomingMessage, ServerResponse } from 'http';
import * as QueryString from 'querystring';
import { URL } from 'url';
import ICoreRequestPayload from '../interfaces/ICoreRequestPayload';
import ITransport, { ITransportEvents } from '../interfaces/ITransport';

const Kb = 1e3;

export class RequestTooLargeError extends Error {}

export function commandForPath(path: string): string {
  return new URL(path, 'http://localhost/').pathname.replace(/^\/+|\/+$/g, '');
}

export default class HttpTransportToClient
  extends TypedEventEmitter<ITransportEvents>
  implements ITransport
{
  private static requestCounter = 1;

  public remoteId: string;
  public isConnected = true;

  constructor(
    public request: IncomingMessage,
    private response: ServerResponse,
  ) {
    super();
    this.remoteId = `${request.socket.remoteAddress}:${request.socket.remotePort}`;
  }

  public send(message: any): Promise<void> {
    const res = this.response;

    try {
      const payload = TypeSerializer.stringify(message);
      res.writeHead(200, {
        'Content-Type': 'text/json',
      });
      res.end(payload);
    } catch (err) {
      if (res.headersSent) res.destroy();
      else {
        res.writeHead(500);
        res.end(String(err));
      }
    }
    this.emit('disconnected');
    return Promise.resolve();
  }

  public async readRequest(
    maxPayloadKb = 1e3,
    dontEmit = false,
  ): Promise<ICoreRequestPayload<any, any>> {
    const req = this.request;
    // a request received by an http server always has a url
    const url = new URL(req.url as string, 'http://localhost/');

    let size = 0;
    const body: Buffer[] = [];
    const maxPayloadSize = maxPayloadKb * Kb;
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      size += (chunk as Buffer).length;
      if (size > maxPayloadSize) {
        req.resume();
        throw new RequestTooLargeError('Max size exceeded!');
      }
      body.push(chunk);
    }
    let args: any;
    if (body.length) {
      const bodyText = Buffer.concat(body).toString();
      const mime = req.headers['content-type']?.split(';', 1)[0].trim().toLowerCase();
      if (mime === 'application/json' || mime === 'text/json') {
        args = TypeSerializer.parse(bodyText);
      } else {
        args = QueryString.parse(bodyText);
      }
    }
    args ??= {};
    const queryParams = Object.fromEntries(url.searchParams.entries());
    Object.assign(args, queryParams);

    let message = args as ICoreRequestPayload<any, any>;
    if (!('command' in message)) {
      const command = commandForPath(req.url as string);
      message = { command, args } as any;
    }
    message.messageId ??= String((HttpTransportToClient.requestCounter += 1));
    if (!dontEmit) {
      this.emit('message', message);
    }
    return message;
  }
}
