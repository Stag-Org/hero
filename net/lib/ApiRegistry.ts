import Logger from '@stag-org/commons/lib/Logger';
import { IncomingMessage, ServerResponse } from 'http';
import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import HttpTransportToClient, {
  commandForPath,
  RequestTooLargeError,
} from './HttpTransportToClient';
import ITransport from '../interfaces/ITransport';
import ConnectionToClient from './ConnectionToClient';
import { IAsyncFunc } from '../interfaces/IApiHandlers';
import IApiHandler from '../interfaces/IApiHandler';
import ICoreRequestPayload from '../interfaces/ICoreRequestPayload';

const { log } = Logger(module);

export default class ApiRegistry<IHandlerMetadata = any> {
  public apiHandlerMetadataFn?: (
    apiRequest: ICoreRequestPayload<any, any>,
    logger: IBoundLog,
    remoteId: string,
  ) => IHandlerMetadata;

  public handlersByCommand: { [command: string]: IAsyncFunc } = Object.create(null);
  public maxPayloadKb = 1000;

  constructor(endpoints: IApiHandler[] = []) {
    this.register(...endpoints);
  }

  public hasHandlerForPath(path: string): boolean {
    return !!this.handlersByCommand[commandForPath(path)];
  }

  public register(...endpoints: IApiHandler[]): void {
    for (const endpoint of endpoints) {
      this.handlersByCommand[endpoint.command] = endpoint.handler.bind(endpoint) as any;
    }
  }

  public createConnection(
    transport: ITransport,
    handlerMetadata?: IHandlerMetadata,
  ): ConnectionToClient<any, any> {
    const connection = new ConnectionToClient(transport, this.handlersByCommand);
    connection.handlerMetadata = handlerMetadata;
    return connection;
  }

  public async handleHttpRoute(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const startTime = Date.now();

    const transport = new HttpTransportToClient(req, res);
    let apiRequest: ICoreRequestPayload<any, any>;
    try {
      apiRequest = await transport.readRequest(this.maxPayloadKb);
    } catch (error) {
      if (!res.destroyed && !res.headersSent) {
        const tooLarge = error instanceof RequestTooLargeError;
        res.writeHead(tooLarge ? 413 : 400, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify({
            data: { message: tooLarge ? 'Request body too large' : 'Invalid request' },
          }),
        );
      }
      return true;
    }
    const { command, messageId } = apiRequest;
    const handler = this.handlersByCommand[command];
    if (!handler) return false;

    const logger = log.createChild(module, {
      remote: transport.remoteId,
      messageId,
      command,
    });

    let data: any;
    let errorAsData = false;
    try {
      logger.info(`api/${apiRequest.command}`, {
        path: req.url,
        apiRequest,
      });

      let args = apiRequest.args;
      if (!Array.isArray(args)) args = [apiRequest.args];

      const handlerMetadata = this.apiHandlerMetadataFn
        ? this.apiHandlerMetadataFn(apiRequest, logger, transport.remoteId)
        : { logger };
      data = await handler(...args, handlerMetadata);
      errorAsData = data instanceof Error;
    } catch (error) {
      logger.error(`api/${apiRequest.command}:ERROR`, {
        error,
      });
      data = error;
    }

    await transport.send({
      responseId: messageId,
      ...(errorAsData ? { errorAsData: true as const } : {}),
      data,
    });

    logger.stats(`api/${apiRequest.command}:END`, { data, millis: Date.now() - startTime });
    return true;
  }
}
