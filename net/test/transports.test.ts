import { randomBytes } from 'crypto';
import * as http from 'http';
import * as net from 'net';
import { AddressInfo, Server } from 'ws';
import WebSocket = require('ws');
import DisconnectedError from '../errors/DisconnectedError';
import ConnectionToClient from '../lib/ConnectionToClient';
import ConnectionToCore from '../lib/ConnectionToCore';
import HttpTransportToCore from '../lib/HttpTransportToCore';
import TransportBridge from '../lib/TransportBridge';
import WsTransportToClient from '../lib/WsTransportToClient';
import WsTransportToCore from '../lib/WsTransportToCore';

describe('WebSocket transports', () => {
  let server: Server;
  let port: number;
  let onConnection: (ws: WebSocket, req: http.IncomingMessage) => void;

  beforeEach(async () => {
    server = new Server({ host: '127.0.0.1', port: 0 });
    server.on('connection', (ws, req) => onConnection(ws, req));
    await new Promise(resolve => server.once('listening', resolve));
    port = (server.address() as AddressInfo).port;
  });

  afterEach(async () => {
    for (const client of server.clients) client.terminate();
    await new Promise(resolve => server.close(resolve));
  });

  test('the same transport can retry a failed handshake', async () => {
    onConnection = () => {};
    const transport = new WsTransportToCore('ws://127.0.0.1:' + port);
    const original = server.shouldHandle;
    server.shouldHandle = () => false;
    await expect(transport.connect()).rejects.toThrow();
    server.shouldHandle = original;
    try {
      await transport.connect();
      expect(transport.isConnected).toBe(true);
    } finally {
      transport.disconnect();
    }
  });

  test('a response encoding failure rejects its request and allows a later request', async () => {
    let first = true;
    onConnection = (ws, req) => {
      new ConnectionToClient(new WsTransportToClient(ws, req), {
        api: () => {
          if (!first) return 'ok';
          first = false;
          return {
            get value(): string {
              throw new Error('unreadable');
            },
          };
        },
      });
    };
    const connection = new ConnectionToCore(new WsTransportToCore('ws://127.0.0.1:' + port));
    try {
      await expect(connection.sendRequest({ command: 'api', args: [] })).rejects.toThrow(
        'serialize',
      );
      await expect(connection.sendRequest({ command: 'api', args: [] })).resolves.toBe('ok');
    } finally {
      await connection.disconnect();
    }
  });

  // a raw socket, so a test can send frames the ws client would refuse to send
  async function openRawWebSocket(): Promise<net.Socket> {
    const socket = net.connect(port, '127.0.0.1');
    socket.on('error', () => null);
    socket.write(
      [
        'GET / HTTP/1.1',
        `Host: 127.0.0.1:${port}`,
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Key: ${randomBytes(16).toString('base64')}`,
        'Sec-WebSocket-Version: 13',
        '',
        '',
      ].join('\r\n'),
    );
    await new Promise(resolve => socket.once('data', resolve));
    return socket;
  }

  test('a client receives plain data that has a __type key unchanged', async () => {
    const data = { name: 'Widget', offers: { __type: 'Map', value: 5 } };
    onConnection = (ws, req) => {
      new ConnectionToClient(new WsTransportToClient(ws, req), { api: () => data });
    };
    const connectionToCore = new ConnectionToCore(new WsTransportToCore(`ws://127.0.0.1:${port}`));
    try {
      await expect(connectionToCore.sendRequest({ command: 'api', args: [] })).resolves.toEqual(
        data,
      );
    } finally {
      await connectionToCore.disconnect();
    }
  });

  test('a client closes a connection that sends an unreadable message', async () => {
    onConnection = ws => ws.on('message', () => ws.send('not json'));
    const connectionToCore = new ConnectionToCore(new WsTransportToCore(`ws://127.0.0.1:${port}`));
    await expect(connectionToCore.sendRequest({ command: 'api', args: [] })).rejects.toThrow(
      DisconnectedError,
    );
  });

  test('a server closes only a connection that sends an unreadable message', async () => {
    // biome-ignore lint/suspicious/noShadow: the outer name is declared after this one
    onConnection = (ws, req) => {
      new ConnectionToClient(new WsTransportToClient(ws, req), { api: () => 'ok' });
    };
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    await new Promise(resolve => ws.once('open', resolve));
    const closed = new Promise(resolve => ws.once('close', resolve));
    ws.send('not json');
    await closed;

    const connectionToCore = new ConnectionToCore(new WsTransportToCore(`ws://127.0.0.1:${port}`));
    try {
      await expect(connectionToCore.sendRequest({ command: 'api', args: [] })).resolves.toBe('ok');
    } finally {
      await connectionToCore.disconnect();
    }
  });

  test('a server answers requests after a message that is not a request', async () => {
    // biome-ignore lint/suspicious/noShadow: the outer name is declared after this one
    onConnection = (ws, req) => {
      new ConnectionToClient(new WsTransportToClient(ws, req), { api: () => 'ok' });
    };
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    await new Promise(resolve => ws.once('open', resolve));
    const response = new Promise(resolve => {
      ws.once('message', data => resolve(JSON.parse(String(data))));
    });
    ws.send('null');
    ws.send(JSON.stringify({ command: 'api', args: [], messageId: '1' }));
    await expect(response).resolves.toEqual({ responseId: '1', data: 'ok' });
    ws.close();
  });

  test.each(['disconnect', 'keep-alive timeout'])(
    'a socket error after a %s is ignored',
    async reason => {
      let transport: WsTransportToClient;
      onConnection = (ws, req) => {
        transport = new WsTransportToClient(ws, req);
      };
      const socket = await openRawWebSocket();
      const closed = new Promise(resolve => socket.once('close', resolve));

      if (reason === 'disconnect') {
        transport!.disconnect();
      } else {
        (transport! as any).lastActivity = 0;
        (transport! as any).checkAlive();
      }
      expect(transport!.isConnected).toBe(false);

      // frames from a client must be masked, so the server rejects this one with an error
      socket.write(Buffer.from([0x81, 0x02, 0x68, 0x69]));
      await closed;
    },
  );
});

test('a direct connection closes when a message can not be serialized', async () => {
  const bridge = new TransportBridge(true);
  new ConnectionToClient(bridge.transportToClient, {
    api: () => ({
      get value(): string {
        throw new Error('unreadable');
      },
    }),
  });
  const connectionToCore = new ConnectionToCore(bridge.transportToCore);
  await expect(connectionToCore.sendRequest({ command: 'api', args: [] })).rejects.toThrow(
    DisconnectedError,
  );
});

test('an http connection fails only a request whose response can not be read', async () => {
  const httpServer = http.createServer((req, res) => {
    req.resume();
    if (req.url === '/redirect') {
      res.writeHead(302, { location: 'http://[' });
      res.end();
    } else {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ data: 'ok' }));
    }
  });
  await new Promise<void>(resolve => httpServer.listen(0, '127.0.0.1', resolve));
  const { port } = httpServer.address() as AddressInfo;
  try {
    const connectionToCore = new ConnectionToCore(
      new HttpTransportToCore(`http://127.0.0.1:${port}`),
    );
    await expect(connectionToCore.sendRequest({ command: 'redirect', args: [] })).rejects.toThrow(
      'Invalid URL',
    );
    await expect(connectionToCore.sendRequest({ command: 'api', args: [] })).resolves.toBe('ok');
  } finally {
    httpServer.closeAllConnections();
    httpServer.close();
  }
});

test('disconnecting the direct bridge retires both transports', () => {
  const bridge = new TransportBridge();
  bridge.transportToCore.disconnect();
  expect(bridge.transportToClient.isConnected).toBe(false);
  const other = new TransportBridge();
  other.transportToClient.emit('disconnected');
  expect(other.transportToCore.isConnected).toBe(false);
});

test('an HTTP transport can reconnect after a completed disconnect', async () => {
  const peer = new HttpTransportToCore('http://127.0.0.1');
  await peer.connect();
  await peer.disconnect();
  await peer.connect();
  expect(peer.isDisconnecting).toBe(false);
  await peer.disconnect();
});

test('disconnect rejects every caller waiting for a WebSocket handshake', async () => {
  const peer = new WsTransportToCore('ws://127.0.0.1:1');
  const attempts = [peer.connect(), peer.connect()];
  peer.disconnect();
  for (const result of await Promise.allSettled(attempts)) expect(result.status).toBe('rejected');
});
