import * as net from 'net';
import * as http from 'http';
import Log, { hasBeenLoggedSymbol } from '@stag-org/commons/lib/Logger';
import MitmRequestContext from '../lib/MitmRequestContext';
import BaseHttpHandler from './BaseHttpHandler';
import { IMitmRequestStart } from '../interfaces/IMitmRequestContext';
import ResourceState from '../interfaces/ResourceState';

const { log } = Log(module);

export default class HttpUpgradeHandler extends BaseHttpHandler {
  private ended = false;
  private upstream?: net.Socket;

  constructor(
    request: Omit<IMitmRequestStart, 'proxyToClientResponse'>,
    readonly clientSocket: net.Socket,
    readonly clientHead: Buffer,
  ) {
    super(request, true, null);
    this.context.setState(ResourceState.ClientToProxyRequest);
    this.context.events.on(
      this.clientSocket,
      'error',
      this.onError.bind(this, 'ClientToProxy.UpgradeSocketError'),
    );
  }

  public async onUpgrade(): Promise<void> {
    try {
      const proxyToServerRequest = await this.createProxyToServerRequest();
      if (!proxyToServerRequest) {
        // no request to the server (it was blocked, or the session closed): the browser's socket closes too
        this.clientSocket.destroy();
        this.cleanup();
        return;
      }

      this.context.events.once(proxyToServerRequest, 'upgrade', (response, socket, head) => {
        this.upstream = socket;
        this.context.events.on(
          socket,
          'error',
          this.onError.bind(this, 'ServerToProxy.UpgradeSocketError'),
        );
        void this.onResponse(response, socket, head).catch(error =>
          this.onError('Upgrade.Response', error),
        );
      });
      this.context.events.once(proxyToServerRequest, 'response', response => {
        if (!(response instanceof http.IncomingMessage)) return;
        // Node already decoded chunked framing. Delimit the rejection by closing the tunnel.
        this.context.serverToProxyResponse = response;
        const rejected = new http.ServerResponse(
          this.context.clientToProxyRequest as http.IncomingMessage,
        );
        rejected.assignSocket(this.clientSocket);
        rejected.shouldKeepAlive = false;
        const headers = { ...response.headers };
        delete headers['transfer-encoding'];
        delete headers.upgrade;
        headers.connection = 'close';
        rejected.once('finish', () => {
          this.clientSocket.end();
          this.context.proxyToServerMitmSocket?.close();
          this.cleanup();
        });
        rejected.on('error', this.onError.bind(this, 'Upgrade.RejectionWrite'));
        response.on('error', this.onError.bind(this, 'Upgrade.RejectionRead'));
        rejected.writeHead(response.statusCode ?? 502, headers);
        response.pipe(rejected);
      });
      // the browser can leave before the server answers: then nothing else would close either side
      this.context.events.once(this.clientSocket, 'end', () => {
        if (this.context.serverToProxyResponse) return;
        proxyToServerRequest.destroy();
        this.clientSocket.destroy();
        this.cleanup();
      });
      proxyToServerRequest.end();
    } catch (err) {
      this.onError('ClientToProxy.UpgradeHandlerError', err as Error);
    }
  }

  protected onError(errorType: string, error: Error): void {
    if (this.ended) return;
    this.ended = true;
    const socket = this.clientSocket;
    const context = this.context;
    const url = context.url.href;
    const session = context.requestSession;
    const sessionId = session?.sessionId ?? null;
    context.setState(ResourceState.Error);

    session?.emit('http-error', { request: MitmRequestContext.toEmittedResource(context), error });

    if (!(error as unknown as Record<symbol, boolean | undefined>)[hasBeenLoggedSymbol]) {
      log.info(`MitmWebSocketUpgrade.${errorType}`, {
        sessionId,
        error,
        url,
      });
    }
    this.upstream?.destroy();
    context.proxyToServerRequest?.destroy();
    context.proxyToServerMitmSocket?.close();
    socket.destroy(error);
    this.cleanup();
  }

  private async onResponse(
    serverResponse: http.IncomingMessage,
    serverSocket: net.Socket,
    serverHead: Buffer,
  ): Promise<void> {
    this.context.setState(ResourceState.ServerToProxyOnResponse);
    serverSocket.pause();
    MitmRequestContext.readHttp1Response(this.context, serverResponse);
    this.context.serverToProxyResponse = serverResponse;

    const clientSocket = this.clientSocket;

    const { proxyToServerMitmSocket, requestSession, events } = this.context;
    if (!proxyToServerMitmSocket || !requestSession) {
      serverSocket.destroy();
      this.onError(
        'ServerToProxy.UpgradeAfterClose',
        new Error('Upgrade response after the request closed'),
      );
      return;
    }

    events.once(clientSocket, 'close', () => proxyToServerMitmSocket.close());
    events.once(serverSocket, 'close', () => proxyToServerMitmSocket.close());
    events.on(clientSocket, 'end', () => proxyToServerMitmSocket.close());
    events.on(serverSocket, 'end', () => proxyToServerMitmSocket.close());
    events.on(proxyToServerMitmSocket, 'close', () => {
      if (this.ended) return;
      this.ended = true;
      this.context.setState(ResourceState.End);
      // don't try to write again
      try {
        clientSocket.destroy();
        serverSocket.destroy();
        this.cleanup();
      } catch {
        // no-operation
      }
    });

    this.context.responseBodySize = 0;
    await requestSession.willSendHttpResponse(this.context);
    if (this.ended || clientSocket.destroyed || serverSocket.destroyed) return;
    let responseMessage = `HTTP/${serverResponse.httpVersion} ${serverResponse.statusCode} ${serverResponse.statusMessage}\r\n`;
    for (const [name, value] of Object.entries(this.context.responseHeaders ?? {})) {
      http.validateHeaderName(name);
      for (const item of Array.isArray(value) ? value : [value]) {
        http.validateHeaderValue(name, item);
        responseMessage += `${name}: ${item}\r\n`;
      }
    }

    this.context.setState(ResourceState.WriteProxyToClientResponseBody);
    clientSocket.write(`${responseMessage}\r\n`, error => {
      if (error) this.onError('ProxyToClient.UpgradeWriteError', error);
    });

    await requestSession.didSendHttpResponse(this.context);

    if (!serverSocket.readable || !serverSocket.writable) {
      this.context.setState(ResourceState.PrematurelyClosed);
      try {
        serverSocket.destroy();
        clientSocket.destroy();
        this.cleanup();
        return;
      } catch {
        // don't log if error
      }
    }

    if (serverResponse.statusCode === 101) {
      clientSocket.setNoDelay(true);
      clientSocket.setTimeout(0);

      serverSocket.setNoDelay(true);
      serverSocket.setTimeout(0);
    }

    serverSocket.pipe(clientSocket);
    clientSocket.pipe(serverSocket);

    serverSocket.resume();
    clientSocket.resume();
    if (serverHead.length > 0) serverSocket.unshift(serverHead);
    if (this.clientHead.length > 0) clientSocket.unshift(this.clientHead);

    const formattedResponse = MitmRequestContext.toEmittedResource(this.context);
    this.context.requestSession?.emit('response', formattedResponse);
    // don't log close since this stays open...
  }

  public static async onUpgrade(
    request: Omit<IMitmRequestStart, 'proxyToClientResponse'> & {
      socket: net.Socket;
      head: Buffer;
    },
  ): Promise<void> {
    const handler = new HttpUpgradeHandler(request, request.socket, request.head);
    await handler.onUpgrade();
  }
}
