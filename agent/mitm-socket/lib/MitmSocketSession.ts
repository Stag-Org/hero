import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import MitmSocket from '..';
import BaseIpcHandler, { IGoIpcOpts } from './BaseIpcHandler';

export default class MitmSocketSession extends BaseIpcHandler {
  protected logger: IBoundLog;

  private readonly socketsById = new Map<number, MitmSocket>();

  constructor(logger: IBoundLog, options: IGoIpcOpts) {
    super({ ...options, mode: 'proxy' });
    this.logger = logger.createChild(module);
  }

  public async requestSocket(socket: MitmSocket): Promise<void> {
    const id = socket.id;
    this.socketsById.set(id, socket);

    socket.once('close', () => this.socketsById.delete(id));

    await this.waitForConnected;

    try {
      await this.sendIpcMessage({
        id,
        socketPath: socket.socketPath,
        ...socket.connectOpts,
      });
    } catch (error) {
      if (this.isClosing) {
        return;
      }
      this.logger.info('MitmSocketSession.requestSocketError', {
        error,
      });
    }
  }

  protected onMessage(rawMessage: string): void {
    if (this.isClosing) return;
    let message: any;
    try {
      message = JSON.parse(rawMessage);
    } catch (error) {
      this.logger.warn('MitmSocketSession.unprocessableMessage', { error });
      return;
    }
    if (this.options.debug) {
      this.logger.info('MitmSocketSession.onMessage', {
        ...message,
      });
    }
    if (!message?.id) return;
    const socket = this.socketsById.get(message.id);
    if (!socket) return;
    try {
      socket.onMessage(message);
    } catch (error) {
      // only this socket's connection is affected
      this.logger.warn('MitmSocketSession.socketMessageError', { error, socketId: socket.id });
      socket.close();
    }
  }

  protected beforeExit(): void {
    for (const socket of this.socketsById.values()) {
      socket.onExit();
    }
    this.socketsById.clear();
  }
}
