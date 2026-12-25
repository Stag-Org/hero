import * as http from 'http';
import createHttpRequestHandler from '../lib/createHttpRequestHandler';
import createWebsocketHandler from '../lib/createWebsocketHandler';
import IServerContext from '../interfaces/IServerContext';
import BaseServer from './BaseServer';
import { IRoutesByPath } from '../lib/Plugin';

export default class HttpServer extends BaseServer {
  private httpServer: http.Server;

  constructor(port: number, routesByPath: IRoutesByPath) {
    super('http', port, routesByPath);
  }

  public override async start(context: IServerContext): Promise<this> {
    await super.start(context);
    const options = {} as http.ServerOptions;

    const httpRequestHandler = createHttpRequestHandler(this, context);
    const websocketHandler = createWebsocketHandler(this, context);
    const server = http.createServer(options, httpRequestHandler);
    server.on('upgrade', websocketHandler);
    await this.listen(server);
    this.httpServer = server;

    return this;
  }

  public async stop(): Promise<any> {
    this.httpServer.close();
    console.log(`HTTP Server closed (port: ${this.port}`);
  }
}
