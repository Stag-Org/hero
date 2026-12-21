import { existsSync, promises as Fs } from 'fs';
import * as http from 'http';
import { AddressInfo } from 'net';
import Server from '../lib/Server';

const userId = `request-errors-${process.pid}`;
const downloadDir = '/tmp/double-agent-download-data';
const hadDownloadDir = existsSync(downloadDir);
let server: Server;
let port: number;

beforeAll(async () => {
  const sessions = new Map<string, any>();
  const collect: any = {
    async createSession() {
      const session = { id: `s${sessions.size + 1}`, requests: [], generatePages: () => ({}) };
      sessions.set(session.id, session);
      return session;
    },
    getSession: (id: string) => sessions.get(id),
    async deleteSession(session: any) {
      if (session) sessions.delete(session.id);
    },
    async shutdown() {},
  };
  server = new Server(collect, 0);
  await server.start();
  port = ((server as any).httpServer.address() as AddressInfo).port;
});

afterAll(async () => {
  await server?.close();
  // the assignment.json files the downloads wrote
  await Fs.rm(`${downloadDir}/${userId}`, { recursive: true, force: true });
  if (!hadDownloadDir) await Fs.rm(downloadDir, { recursive: true, force: true });
});

test('answers a download for an unknown user', async () => {
  const res = await get('/download?userId=nope');
  expect(res.status).toBe(404);
});

test('answers a download of an assignment that saved no profiles', async () => {
  const { assignment } = JSON.parse(
    (await get(`/?userId=${userId}&userAgentId=mac-os-14--chrome-120-0`)).body.toString(),
  );
  const res = await get(`/download/${assignment.id}?userId=${userId}`);
  expect(res.status).toBe(200);
  expect(res.headers['content-type']).toBe('application/gzip');
});

test('keeps answering after a request fails', async () => {
  const res = await get('/favicon.ico');
  expect(res.status).toBe(200);
});

function get(
  path: string,
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port, path, timeout: 5e3 }, res => {
      const chunks: Buffer[] = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () =>
        resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }),
      );
    });
    req.on('timeout', () => req.destroy(new Error('No answer')));
    req.on('error', reject);
  });
}
