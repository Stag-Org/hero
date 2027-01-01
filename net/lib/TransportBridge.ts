import ITypedEventEmitter from '@stag-org/commons/interfaces/ITypedEventEmitter';
import TypeSerializer from '@stag-org/commons/lib/TypeSerializer';
import EmittingTransportToClient from './EmittingTransportToClient';
import EmittingTransportToCore from './EmittingTransportToCore';

export default class TransportBridge {
  public transportToClient = new EmittingTransportToClient();
  public transportToCore = new EmittingTransportToCore();

  constructor(
    public shouldSerialize = false,
    private serializationMarker = 'DIRECT',
  ) {
    this.transportToClient.on('disconnected', () => {
      this.transportToClient.isConnected = false;
      if (this.transportToCore.isConnected) this.transportToCore.disconnect();
    });
    this.transportToCore.on('disconnected', () => {
      if (this.transportToClient.isConnected) this.transportToClient.emit('disconnected');
    });
    this.transportToCore.on('connected', () => {
      this.transportToClient.isConnected = true;
    });
    this.transportToClient.on('outbound', msg => this.sendToTransport(msg, this.transportToCore));
    this.transportToCore.on('outbound', msg => this.sendToTransport(msg, this.transportToClient));
  }

  private async sendToTransport(
    message: any,
    transport: ITypedEventEmitter<{ message: any }>,
  ): Promise<void> {
    await new Promise(process.nextTick);
    if (!this.transportToClient.isConnected || !this.transportToCore.isConnected) return;
    try {
      if (this.shouldSerialize) {
        message = TypeSerializer.parse(TypeSerializer.stringify(message), this.serializationMarker);
      }
      transport.emit('message', message);
    } catch (error) {
      // close only this connection when a message can't be delivered
      this.transportToClient.emit('disconnected', error as Error);
    }
  }
}
