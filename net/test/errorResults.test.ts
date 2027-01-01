import ConnectionToClient from '../lib/ConnectionToClient';
import ConnectionToCore from '../lib/ConnectionToCore';
import TransportBridge from '../lib/TransportBridge';

test.each([false, true])(
  'a handler can return Error as ordinary data (serialize = %s)',
  async serialize => {
    const bridge = new TransportBridge(serialize);
    const client = new ConnectionToCore(bridge.transportToCore);
    new ConnectionToClient(bridge.transportToClient, {
      inspect: () => new TypeError('diagnostic'),
    });
    try {
      const result = await client.sendRequest({ command: 'inspect', args: [] });
      expect(result).toBeInstanceOf(TypeError);
      expect((result as Error).message).toBe('diagnostic');
    } finally {
      await client.disconnect();
    }
  },
);

test.each([false, true])('thrown handler errors still reject (serialize = %s)', async serialize => {
  const bridge = new TransportBridge(serialize);
  const client = new ConnectionToCore(bridge.transportToCore);
  new ConnectionToClient(bridge.transportToClient, {
    inspect: () => {
      throw new TypeError('failed');
    },
  });
  try {
    await expect(client.sendRequest({ command: 'inspect', args: [] })).rejects.toThrow('failed');
  } finally {
    await client.disconnect();
  }
});
