import { Helpers, networkTest, TestLogger } from '@stag-org/unblocked-agent-testing';
import { createPromise } from '@stag-org/commons/lib/utils';
import * as http2 from 'http2';
import * as stream from 'stream';
import WebSocket = require('ws');
import { getTlsConnection, httpGetWithSocket } from '@stag-org/unblocked-agent-testing/helpers';
import * as https from 'https';
import { IncomingMessage } from 'http';
import * as net from 'net';
import MitmSocket from '../index';
import MitmSocketSession from '../lib/MitmSocketSession';

afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

let sessionId = 1;
let mitmSocketSession: MitmSocketSession;
beforeEach(() => {
  sessionId += 1;
  TestLogger.testNumber = sessionId;
});
beforeAll(() => {
  mitmSocketSession = new MitmSocketSession(TestLogger.forTest(module), {
    clientHelloId: 'chrome-115',
    rejectUnauthorized: false,
  });
  Helpers.onClose(() => mitmSocketSession.close(), true);
});

test('should be able to send a tls connection', async () => {
  const htmlString = 'Secure as anything!';
  const server = await Helpers.runHttpsServer((req, res) => {
    return res.end(htmlString);
  });

  const tlsConnection = getTlsConnection(server.port);
  await tlsConnection.connect(mitmSocketSession);
  const httpResponse = await httpGetWithSocket(`${server.baseUrl}/any`, {}, tlsConnection.socket!);
  expect(httpResponse).toBe(htmlString);
});

test('should handle http2 requests', async () => {
  // biome-ignore lint/suspicious/noShadow: the outer name is declared after this one
  const httpServer = await Helpers.runHttp2Server((request, response) => {
    response.end('I am h2');
  });
  const tlsConnection = getTlsConnection(httpServer.port);

  await tlsConnection.connect(mitmSocketSession);
  expect(tlsConnection.alpn).toBe('h2');

  const client = http2.connect('https://ulixee.org', {
    createConnection: () => tlsConnection.socket!,
  });
  closeAfterTest(client);

  const request = client.request({ ':path': '/' });
  const httpResponse = await readResponse(request);
  expect(httpResponse).toBe('I am h2');
  client.destroy();
});

// interop check: Google's servers send ALPS settings (accept-ch), which a local Node server can't (#119)
networkTest('should be able to hit google using a Chrome Emulator', async () => {
  const socketSession = new MitmSocketSession(TestLogger.forTest(module), {
    clientHelloId: 'chrome-115',
    rejectUnauthorized: false,
  });
  Helpers.needsClosing.push(socketSession);
  const tlsConnection = new MitmSocket(String(sessionId), TestLogger.forTest(module), {
    host: 'google.com',
    port: '443',
    servername: 'google.com',
    isSsl: true,
  });
  Helpers.onClose(async () => tlsConnection.close());

  await tlsConnection.connect(socketSession);
  expect(tlsConnection.alpn).toBe('h2');
  // this is an encoded application settings set
  expect(tlsConnection.rawApplicationSettings).toBeTruthy();
  expect(tlsConnection.alps?.acceptCh).toBeTruthy();

  const client = http2.connect('https://www.google.com', {
    createConnection: () => tlsConnection.socket!,
  });
  closeAfterTest(client);

  const request = client.request({ ':path': '/' });
  const httpResponse = await readResponse(request);
  expect(httpResponse).toBeTruthy();
  expect(httpResponse).toMatch(/<\/body><\/html>$/i);
});

// interop check against a real CDN; "should handle http2 requests" covers the same path locally (#119)
networkTest('should be able to hit gstatic using a Chrome Emulator', async () => {
  const tlsConnection = new MitmSocket(String(sessionId), TestLogger.forTest(module), {
    host: 'www.gstatic.com',
    port: '443',
    servername: 'www.gstatic.com',
    isSsl: true,
  });
  Helpers.onClose(async () => tlsConnection.close());

  await tlsConnection.connect(mitmSocketSession);
  expect(tlsConnection.alpn).toBe('h2');

  const client = http2.connect('https://www.gstatic.com', {
    createConnection: () => tlsConnection.socket!,
  });
  closeAfterTest(client);

  const request = client.request({
    ':path': '/firebasejs/4.9.1/firebase.js',
  });
  const httpResponse = await readResponse(request);
  expect(httpResponse).toBeTruthy();
});

test('should be able to hit a server that disconnects', async () => {
  const server = await Helpers.runHttpsServer(async (req, res) => {
    res.socket!.end(
      `HTTP/1.1 301 Moved Permanently\r\nContent-Length: 0\r\nConnection: close\r\nLocation: https://www.location2.com\r\n\r\n`,
    );
  });

  const tlsConnection = new MitmSocket(String(sessionId), TestLogger.forTest(module), {
    host: `localhost`,
    port: String(server.port),
    servername: 'localhost',
    keepAlive: true,
    isSsl: true,
  });
  Helpers.onClose(async () => tlsConnection.close());

  await tlsConnection.connect(mitmSocketSession);
  expect(tlsConnection.alpn).toBe('http/1.1');
  const request = https.request({
    method: 'GET',
    path: '/',
    host: 'localhost',
    port: server.port,
    createConnection() {
      return tlsConnection.socket;
    },
  });

  const responsePromise = new Promise<IncomingMessage>(resolve => request.on('response', resolve));
  request.end();
  const response = await responsePromise;
  expect(response.headers).toEqual({
    'content-length': '0',
    connection: 'close',
    location: 'https://www.location2.com',
  });
});

// only test this manually
// biome-ignore lint/suspicious/noSkippedTests: skipped on purpose
test.skip('should be able to get scripts from unpkg using Chrome emulator', async () => {
  const socketSession = new MitmSocketSession(TestLogger.forTest(module), {
    clientHelloId: 'chrome-115',
    rejectUnauthorized: false,
  });
  Helpers.needsClosing.push(socketSession);
  const tlsConnection = new MitmSocket(String(sessionId), TestLogger.forTest(module), {
    host: 'unpkg.com',
    port: '443',
    servername: 'unpkg.com',
    isSsl: true,
  });
  Helpers.onClose(async () => tlsConnection.close());

  await tlsConnection.connect(socketSession);
  expect(tlsConnection.alpn).toBe('h2');

  const client = http2.connect('https://unpkg.com', {
    createConnection: () => tlsConnection.socket!,
  });
  closeAfterTest(client);

  {
    const request = client.request({ ':path': '/react@16.7.0/umd/react.production.min.js' });
    const httpResponse = await readResponse(request);
    expect(httpResponse).toBeTruthy();
    expect(httpResponse).toMatch(/\(function\(/);
  }
  {
    const request = client.request({
      ':path': '/react-dom@16.7.0/umd/react-dom.production.min.js',
    });
    const httpResponse = await readResponse(request);
    expect(httpResponse).toBeTruthy();
    expect(httpResponse).toMatch(/\(function\(/);
  }
});

test('should handle websockets', async () => {
  const htmlString = 'Secure as anything!';
  const server = await Helpers.runHttpsServer((req, res) => res.end(htmlString));
  const messageCount = 500;

  const wsServer = new WebSocket.Server({ server: server.server });
  wsServer.on('connection', async (ws: WebSocket) => {
    for (let i = 0; i < messageCount; i += 1) {
      await new Promise(resolve =>
        ws.send(i, () => {
          setTimeout(resolve, 2);
        }),
      );
    }
  });

  const tlsConnection = getTlsConnection(server.port, undefined, true);
  tlsConnection.connectOpts.keepAlive = true;
  await tlsConnection.connect(mitmSocketSession);

  const wsClient = new WebSocket(`wss://localhost:${server.port}`, {
    rejectUnauthorized: false,
    createConnection: () => tlsConnection.socket!,
  });

  Helpers.onClose(async () => wsClient.close());

  const messages: WebSocket.Data[] = [];
  const messagePromise = createPromise();
  wsClient.on('open', () => {
    wsClient.on('message', msg => {
      messages.push(msg);
      if (messages.length === messageCount) {
        messagePromise.resolve();
      }
    });
  });
  await messagePromise.promise;
  expect(messages.length).toBe(messageCount);
}, 35e3);

test('should handle upstream disconnects', async () => {
  const server = await Helpers.runHttpsServer((req, res) => {
    res.connection!.end();
  });

  const tlsConnection = getTlsConnection(server.port);
  await tlsConnection.connect(mitmSocketSession);

  await expect(
    httpGetWithSocket(`${server.baseUrl}/any`, {}, tlsConnection.socket!),
  ).rejects.toThrow();
});

describe('connected messages', () => {
  async function acceptControlMessage(connection: MitmSocket, frame: Buffer) {
    await connection.connect({
      requestSocket: async () => {
        connection.onMessage(connectedMessage(frame));
        expect(connection.isConnected).toBe(false);
        // The worker normally supplies the second channel independently.
        connection.onConnected(new net.Socket());
      },
    } as unknown as MitmSocketSession);
  }

  test('should read the first entry of an ACCEPT_CH frame', () => {
    const tlsConnection = getTlsConnection(443, 'example.com');
    tlsConnection.onMessage(
      connectedMessage(
        Buffer.concat([
          acceptChEntry('https://a.example', 'Sec-CH-UA-Model, Sec-CH-UA-Platform-Version'),
          acceptChEntry('https://b.example', 'DPR'),
        ]),
      ),
    );
    expect(tlsConnection.alps?.acceptCh).toEqual({
      domain: 'https://a.example',
      headers: ['Sec-CH-UA-Model', 'Sec-CH-UA-Platform-Version'],
    });
  });

  test('should keep the ids of ALPS settings', () => {
    const tlsConnection = getTlsConnection(443, 'example.com');
    const message = connectedMessage(acceptChEntry('https://example.com', 'DPR'));
    // the connect process sends Go's http2.Setting, which has these names
    message.alps.Settings = [{ ID: 3, Val: 100 }];
    tlsConnection.onMessage(message);
    expect(tlsConnection.alps?.settings).toEqual([{ id: 3, value: 100 }]);
  });

  test('should connect when an ACCEPT_CH frame has an empty value', async () => {
    const tlsConnection = getTlsConnection(443, 'example.com');
    const onConnect = vi.fn();
    tlsConnection.on('connect', onConnect);
    await acceptControlMessage(tlsConnection, acceptChEntry('https://example.com', ''));
    expect(onConnect).toHaveBeenCalledTimes(1);
    expect(tlsConnection.alps?.acceptCh).toEqual({ domain: 'https://example.com', headers: [] });
  });

  test('should connect when an ACCEPT_CH frame is truncated', async () => {
    for (const frame of [
      Buffer.from([0]),
      acceptChEntry('https://example.com', 'DPR').subarray(0, 20),
      acceptChEntry('https://example.com', 'DPR').subarray(0, 23),
    ]) {
      const tlsConnection = getTlsConnection(443, 'example.com');
      const onConnect = vi.fn();
      tlsConnection.on('connect', onConnect);
      await acceptControlMessage(tlsConnection, frame);
      expect(onConnect).toHaveBeenCalledTimes(1);
      expect(tlsConnection.alpn).toBe('h2');
      expect(tlsConnection.alps?.acceptCh).toBeUndefined();
    }
  });
});

describe('ipc messages', () => {
  let socketSession: MitmSocketSession;
  let ipcSocket: net.Socket;
  beforeAll(async () => {
    socketSession = new MitmSocketSession(TestLogger.forTest(module), {
      clientHelloId: 'chrome-115',
      rejectUnauthorized: false,
    });
    Helpers.onClose(() => socketSession.close(), true);
    await socketSession.waitForConnected;
    ipcSocket = (socketSession as any).ipcSocket;
  });

  function addSocket(): MitmSocket {
    const tlsConnection = getTlsConnection(443, 'example.com');
    // requestSocket would ask the connect process to dial the host
    const socketsById: Map<number, MitmSocket> = (socketSession as any).socketsById;
    socketsById.set(tlsConnection.id, tlsConnection);
    Helpers.onClose(() => socketsById.delete(tlsConnection.id));
    return tlsConnection;
  }

  test('should skip an ipc message that is not json', () => {
    const tlsConnection = addSocket();
    const onMessage = vi.spyOn(tlsConnection, 'onMessage');
    const data = `{"id":${tlsConnection.id},\nnot json\n{"id":${tlsConnection.id},"status":"eof"}\n`;
    expect(() => ipcSocket.emit('data', Buffer.from(data))).not.toThrow();
    expect(onMessage).toHaveBeenCalledTimes(1);
    expect(tlsConnection.receivedEOF).toBe(true);
    expect(socketSession.isClosing).toBe(false);
  });

  test('should keep handling ipc messages after one fails', () => {
    const tlsConnection = addSocket();
    const onMessage = vi.spyOn(socketSession as any, 'onMessage').mockImplementationOnce(() => {
      throw new Error('Unexpected message');
    });
    Helpers.onClose(() => onMessage.mockRestore());
    const data = `{"id":${tlsConnection.id},"status":"eof"}\n`.repeat(2);
    expect(() => ipcSocket.emit('data', Buffer.from(data))).not.toThrow();
    expect(onMessage).toHaveBeenCalledTimes(2);
    expect(tlsConnection.receivedEOF).toBe(true);
    expect(socketSession.isClosing).toBe(false);
  });

  test('should close only the socket whose ipc message fails', () => {
    const failing = addSocket();
    const working = addSocket();
    vi.spyOn(failing, 'onMessage').mockImplementation(() => {
      throw new Error('Unexpected message');
    });
    const data = [failing.id, working.id].map(id => `{"id":${id},"status":"eof"}\n`).join('');
    expect(() => ipcSocket.emit('data', Buffer.from(data))).not.toThrow();
    expect(failing.isClosing).toBe(true);
    expect(working.isClosing).toBe(false);
    expect(working.receivedEOF).toBe(true);
    expect(socketSession.isClosing).toBe(false);
  });
});

function acceptChEntry(origin: string, value: string): Buffer {
  const originBytes = Buffer.from(origin);
  const valueBytes = Buffer.from(value);
  const entry = Buffer.alloc(4 + originBytes.length + valueBytes.length);
  entry.writeUInt16BE(originBytes.length, 0);
  originBytes.copy(entry, 2);
  entry.writeUInt16BE(valueBytes.length, 2 + originBytes.length);
  valueBytes.copy(entry, 4 + originBytes.length);
  return entry;
}

// the message the connect process sends once it has connected to a server that sent ALPS settings
function connectedMessage(acceptChFrame: Buffer): any {
  return {
    status: 'connected',
    alpn: 'h2',
    rawApplicationSettings: Buffer.from([0]).toString('base64'),
    alps: { AcceptChPayload: acceptChFrame.toString('base64'), Settings: [] },
  };
}

function closeAfterTest(session: http2.ClientHttp2Session) {
  Helpers.onClose(() => {
    session.destroy();
  });
}

async function readResponse(res: stream.Readable) {
  return (await Helpers.readableToBuffer(res)).toString();
}
