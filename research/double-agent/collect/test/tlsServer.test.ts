import Config from '@double-agent/config';
import { readFileSync } from 'fs';
import * as https from 'https';
import * as net from 'net';
import * as Path from 'path';
import { Duplex } from 'stream';
import * as tls from 'tls';
import TlsServer from '../servers/TlsServer';

const { TlsDomain } = Config.collect.domains;
const certsDir = Path.resolve(__dirname, '../../../../testing/certs');
const testCerts = {
  key: readFileSync(`${certsDir}/key.pem`),
  cert: readFileSync(`${certsDir}/cert.pem`),
};
// the servers read their certificates from Certs: use the test ones
// eslint-disable-next-line @typescript-eslint/no-var-requires
require('../servers/Certs').tlsCerts = () => testCerts;

let server: TlsServer;
let port: number;

beforeAll(async () => {
  port = await findFreePort();
  const session = { id: 'session1', recordRequest() {} };
  const context: any = {
    sessionTracker: {
      getSession: id => (id === session.id ? session : undefined),
      touchSession() {},
    },
    plugin: { id: 'test' },
  };
  const routes: any = {
    '/hello': {
      protocol: 'tls',
      path: '/hello',
      handlerFn: ctx =>
        ctx.res.end(JSON.stringify({ hasClientHello: !!ctx.req.clientHello?.fields })),
    },
  };
  server = await new TlsServer(port, routes).start(context);
});

afterAll(() => server?.stop());

test('reads the ClientHello of a TLS connection', async () => {
  expect(await requestHello()).toEqual({ hasClientHello: true });
  // in records of its own
  expect(await requestHello(4)).toEqual({ hasClientHello: true });
});

test('skips a ClientHello split over more than 16 records', async () => {
  expect(await requestHello(20)).toEqual({ hasClientHello: false });
});

test('stops reading a ClientHello that is not complete after 64 KB', async () => {
  // a ClientHello that says it is 16 MB long, in full records
  const records: Buffer[] = [];
  for (let i = 0; i < 8; i += 1) {
    const record = Buffer.alloc(5 + 16384);
    record.set([0x16, 0x03, 0x01, 0x40, 0x00]);
    if (i === 0) record.set([0x01, 0xff, 0xff, 0xff], 5);
    records.push(record);
  }
  expect(await millisToAnswer(Buffer.concat(records))).toBeLessThan(5e3);
});

// Sends these bytes on a new connection: the time until the server answers or closes it (the child waits 10 seconds
// for a ClientHello before it hands a connection over)
function millisToAnswer(bytes: Buffer): Promise<number> {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const socket = net.connect(port, '127.0.0.1', () => socket.write(bytes));
    const done = (): void => {
      socket.destroy();
      resolve(Date.now() - start);
    };
    socket.once('data', done);
    socket.once('close', done);
    socket.on('error', () => null);
    socket.setTimeout(20e3, () => {
      socket.destroy();
      reject(new Error('No answer'));
    });
  });
}

// Requests /hello. With recordCount, the ClientHello goes in that many TLS records.
function requestHello(recordCount?: number): Promise<{ hasClientHello: boolean }> {
  return new Promise((resolve, reject) => {
    const req = https.get(
      {
        host: '127.0.0.1',
        port,
        path: '/test/hello?sessionId=session1',
        headers: { host: TlsDomain },
        servername: TlsDomain,
        rejectUnauthorized: false,
        // with an agent, createConnection isn't used
        agent: recordCount ? undefined : false,
        timeout: 10e3,
        createConnection: recordCount
          ? () =>
              tls.connect({
                socket: splitFirstRecord(net.connect(port, '127.0.0.1'), recordCount),
                servername: TlsDomain,
                rejectUnauthorized: false,
              })
          : undefined,
      },
      res => {
        let text = '';
        res.on('data', chunk => (text += chunk));
        res.on('end', () => resolve(JSON.parse(text)));
      },
    );
    req.on('timeout', () => req.destroy(new Error('No answer')));
    req.on('error', reject);
  });
}

// The socket, with the first TLS record written to it split into this many records
function splitFirstRecord(socket: net.Socket, recordCount: number): Duplex {
  let isFirstWrite = true;
  const stream = new Duplex({
    write(chunk: Buffer, _encoding, callback) {
      if (!isFirstWrite) return void socket.write(chunk, callback);
      isFirstWrite = false;
      const length = chunk.readUInt16BE(3);
      const fragment = chunk.subarray(5, 5 + length);
      const size = Math.ceil(fragment.length / recordCount);
      const records: Buffer[] = [];
      for (let offset = 0; offset < fragment.length; offset += size) {
        const part = fragment.subarray(offset, offset + size);
        const header = Buffer.from(chunk.subarray(0, 5));
        header.writeUInt16BE(part.length, 3);
        records.push(header, part);
      }
      socket.write(Buffer.concat([...records, chunk.subarray(5 + length)]), callback);
    },
    read() {},
    final(callback) {
      socket.end(callback);
    },
    destroy(error, callback) {
      socket.destroy();
      callback(error);
    },
  });
  socket.on('data', data => stream.push(data));
  socket.on('end', () => stream.push(null));
  socket.on('error', error => stream.destroy(error));
  return stream;
}

function findFreePort(): Promise<number> {
  const probe = net.createServer();
  return new Promise((resolve, reject) => {
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port: freePort } = probe.address() as net.AddressInfo;
      probe.close(() => resolve(freePort));
    });
  });
}
