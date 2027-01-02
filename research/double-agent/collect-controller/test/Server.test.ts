import { existsSync, promises as Fs } from 'fs';
import * as http from 'http';
import { AddressInfo } from 'net';
import * as Os from 'os';
import * as Path from 'path';
import * as Tar from 'tar';
import Server from '../lib/Server';

const token = 'test-token-4f1c2b9e7d';
let tmpDir: string;
let profilesDir: string;
let server: Server;
let baseUrl: string;
const collect = createCollect();

beforeAll(async () => {
  tmpDir = await Fs.mkdtemp(Path.join(Os.tmpdir(), 'da-controller-'));
  profilesDir = Path.join(tmpDir, 'profiles');
  server = new Server(collect, 0, { token, host: '127.0.0.1', dataDir: profilesDir });
  await server.start();
  baseUrl = `http://127.0.0.1:${portOf(server)}`;
});

afterAll(async () => {
  await server?.close();
  await Fs.rm(tmpDir, { recursive: true, force: true });
});

test('answers only requests that send the token', async () => {
  expect((await request('/favicon.ico', { token: null })).status).toBe(401);
  expect((await request('/favicon.ico', { token: 'test-token-4f1c2b9e7e' })).status).toBe(401);
  expect((await request('/favicon.ico', { token: `${token}x` })).status).toBe(401);
  expect((await request('/?userId=someone', { token: null })).status).toBe(401);
  expect((await request('/favicon.ico')).status).toBe(200);
});

test('without a token, only starts on a loopback address', async () => {
  const everywhere = new Server(collect, 0, {
    token: '',
    host: '0.0.0.0',
    dataDir: Path.join(tmpDir, 'open'),
  });
  await expect(everywhere.start()).rejects.toThrow('DA_CONTROLLER_TOKEN');

  const local = new Server(createCollect(), 0, { token: '', dataDir: Path.join(tmpDir, 'local') });
  await local.start();
  try {
    expect(addressOf(local).address).toBe('127.0.0.1');
  } finally {
    await local.close();
  }
});

test('takes user ids of letters, digits, - and _ only', async () => {
  for (const userId of ['..', '../../etc', 'a/b', '.hidden', '__proto__', 'a b', '']) {
    const res = await request(`/finish?userId=${encodeURIComponent(userId)}`);
    expect([userId, res.status]).toEqual([userId, 400]);
  }
  const res = await request('/download/..?userId=someone');
  expect(res.status).toBe(400);
});

test('never takes a folder or a file path from the request', async () => {
  const outside = Path.join(tmpDir, 'outside');
  let res = await request(`/?userId=pathless&dataDir=${encodeURIComponent(outside)}`);
  expect(res.status).toBe(400);
  res = await request(
    `/create?userId=pathless&userAgentsToTestPath=${encodeURIComponent('/etc/hosts')}`,
  );
  expect(res.status).toBe(400);
  expect(existsSync(outside)).toBe(false);
});

test('takes the user agents to test in the body of POST /create', async () => {
  const userAgent = {
    operatingSystemId: 'mac-os-14',
    browserId: 'chrome-120-0',
    string: 'Mozilla/5.0',
    pickTypes: [],
    usagePercent: { popular: 0, random: 0 },
  };
  let res = await request('/create?userId=creator', {
    method: 'POST',
    body: { userAgentsToTest: [userAgent] },
  });
  expect(res.status).toBe(200);
  expect(JSON.parse(res.body.toString()).assignments.map(x => x.id)).toEqual([
    'mac-os-14--chrome-120-0',
  ]);

  res = await request('/create?userId=creator', {
    method: 'POST',
    body: { userAgentsToTest: [{ ...userAgent, operatingSystemId: '../../x' }] },
  });
  expect(res.status).toBe(400);
  res = await request('/create?userId=creator', {
    method: 'POST',
    body: { userAgentsToTest: [userAgent], padding: 'x'.repeat(11 * 1024 * 1024) },
  });
  expect(res.status).toBe(413);
});

test('keeps profiles in its own folder, readable by its user only, until they are downloaded', async () => {
  const res = await request('/?userId=reader&userAgentId=mac-os-14--chrome-120-0');
  expect(res.status).toBe(200);
  const { assignment } = JSON.parse(res.body.toString());
  expect(assignment.dataDir).toBeUndefined();
  const session = collect.getSession(assignment.sessionId);
  session.onSavePluginProfile({ id: 'http-basic-headers' }, { userAgentId: 'x', data: { a: 1 } });

  const download = await request('/download?userId=reader');
  expect(download.status).toBe(200);
  expect(await listArchive(download.body)).toEqual(
    expect.arrayContaining([
      'individual/reader/assignment.json',
      'individual/reader/raw-data/http-basic-headers.json',
    ]),
  );

  const userDir = Path.join(profilesDir, 'reader');
  const file = Path.join(userDir, 'individual', 'reader', 'raw-data', 'http-basic-headers.json');
  // Windows has no POSIX modes: Node reports 0o666 for every file there
  if (process.platform !== 'win32') {
    expect((await Fs.stat(file)).mode & 0o777).toBe(0o600);
    expect((await Fs.stat(Path.dirname(file))).mode & 0o777).toBe(0o700);
    expect((await Fs.stat(profilesDir)).mode & 0o777).toBe(0o700);
  }

  expect((await request('/finish?userId=reader')).status).toBe(200);
  expect(existsSync(userDir)).toBe(false);

  // one assignment's profiles: removed once sent
  const single = JSON.parse(
    (await request('/?userId=single&userAgentId=mac-os-14--chrome-120-0')).body.toString(),
  ).assignment;
  collect.getSession(single.sessionId).onSavePluginProfile({ id: 'tcp' }, { data: {} });
  const singleDownload = await request(`/download/${single.id}?userId=single`);
  expect(await listArchive(singleDownload.body)).toEqual(['tcp.json']);
  // removed after the response has ended
  const singleDir = Path.join(profilesDir, 'single');
  for (let i = 0; i < 50 && existsSync(singleDir); i += 1) {
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  expect(existsSync(singleDir)).toBe(false);
});

test("downloading one assignment keeps the user's other assignments (#234)", async () => {
  const userAgents = ['mac-os-14', 'windows-11'].map(operatingSystemId => ({
    operatingSystemId,
    browserId: 'chrome-120-0',
    string: 'Mozilla/5.0',
    pickTypes: [],
    usagePercent: { popular: 0, random: 0 },
  }));
  const created = await request('/create?userId=several', {
    method: 'POST',
    body: { userAgentsToTest: userAgents },
  });
  const ids: string[] = JSON.parse(created.body.toString()).assignments.map(x => x.id);
  expect(ids).toHaveLength(2);
  for (const id of ids) {
    const { assignment } = JSON.parse(
      (await request(`/activate/${id}?userId=several`)).body.toString(),
    );
    collect.getSession(assignment.sessionId).onSavePluginProfile({ id: 'tcp' }, { id });
  }

  const first = await request(`/download/${ids[0]}?userId=several`);
  expect(first.status).toBe(200);
  expect(await listArchive(first.body)).toEqual(['tcp.json']);
  const second = await request(`/download/${ids[1]}?userId=several`);
  expect(second.status).toBe(200);
  expect(await listArchive(second.body)).toEqual(['tcp.json']);

  // the last download removes the user
  expect((await request(`/download/${ids[1]}?userId=several`)).status).toBe(500);
  const userDir = Path.join(profilesDir, 'several');
  for (let i = 0; i < 50 && existsSync(userDir); i += 1) {
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  expect(existsSync(userDir)).toBe(false);
});

function createCollect(): any {
  const sessions = new Map<string, any>();
  let count = 0;
  return {
    async createSession() {
      count += 1;
      const session = { id: `session-${count}`, requests: [], generatePages: () => ({}) };
      sessions.set(session.id, session);
      return session;
    },
    getSession: (id: string) => sessions.get(id),
    async deleteSession(session: any) {
      if (session) sessions.delete(session.id);
    },
    async shutdown() {},
  };
}

function addressOf(instance: Server): AddressInfo {
  return (instance as any).httpServer.address() as AddressInfo;
}

function portOf(instance: Server): number {
  return addressOf(instance).port;
}

function request(
  path: string,
  options: { token?: string | null; method?: string; body?: any } = {},
): Promise<{ status: number; body: Buffer }> {
  const sendToken = options.token === undefined ? token : options.token;
  const headers: Record<string, string> = {};
  if (sendToken) headers.authorization = `Bearer ${sendToken}`;
  if (options.body) headers['content-type'] = 'application/json';
  return new Promise((resolve, reject) => {
    // a path, not a URL, so dot segments reach the server as sent
    const { hostname, port } = new URL(baseUrl);
    const req = http.request(
      { hostname, port, path, method: options.method ?? 'GET', headers },
      res => {
        const chunks: Buffer[] = [];
        res.on('data', chunk => chunks.push(chunk));
        res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks) }));
      },
    );
    req.on('error', reject);
    req.end(options.body ? JSON.stringify(options.body) : undefined);
  });
}

async function listArchive(archive: Buffer): Promise<string[]> {
  const paths: string[] = [];
  await new Promise<void>((resolve, reject) => {
    const parser = new Tar.Parser({
      onReadEntry: entry => {
        paths.push(entry.path);
        entry.resume();
      },
    });
    parser.on('end', resolve);
    parser.on('error', reject);
    parser.end(archive);
  });
  return paths;
}

test('an interrupted assignment download can be retried', async () => {
  const userId = 'retry';
  const { assignment } = JSON.parse(
    (await request('/?userId=retry&userAgentId=mac-os-14--chrome-120-0')).body.toString(),
  );
  collect.getSession(assignment.sessionId).onSavePluginProfile({ id: 'tcp' }, { data: {} });
  const failed = {
    writeHead: () => {
      throw new Error('client disconnected');
    },
    destroy: vi.fn(),
  };
  await (server as any).downloadAssignmentProfiles(null, failed, {
    userId,
    assignmentId: assignment.id,
  });
  expect(failed.destroy).toHaveBeenCalled();
  const download = await request('/download/' + assignment.id + '?userId=retry');
  expect(await listArchive(download.body)).toEqual(['tcp.json']);
});

test('refuses to erase another controller storage directory', async () => {
  const dir = Path.join(tmpDir, 'owned');
  await Fs.mkdir(dir);
  await Fs.writeFile(Path.join(dir, 'keep'), 'mine');
  const next = new Server(createCollect(), 0, { token, dataDir: dir });
  await expect(next.start()).rejects.toMatchObject({ code: 'EEXIST' });
  expect(await Fs.readFile(Path.join(dir, 'keep'), 'utf8')).toBe('mine');
});
test('a failed profile write prevents a successful download', async () => {
  const { assignment } = JSON.parse(
    (await request('/?userId=broken&userAgentId=mac-os-14--chrome-120-0')).body.toString(),
  );
  const cycle: any = {};
  cycle.data = cycle;
  collect.getSession(assignment.sessionId).onSavePluginProfile({ id: 'tcp' }, cycle);
  expect((await request('/download?userId=broken')).status).toBe(500);
});

test('a replacement collection excludes stale profiles and late writes', async () => {
  const create = async () =>
    JSON.parse(
      (await request('/?userId=replace&userAgentId=mac-os-14--chrome-120-0')).body.toString(),
    ).assignment;
  const first = await create();
  const write = collect.getSession(first.sessionId).onSavePluginProfile;
  write({ id: 'obsolete' }, {});
  const second = await create();
  expect(collect.getSession(first.sessionId)).toBeUndefined();
  write({ id: 'late' }, {});
  collect.getSession(second.sessionId).onSavePluginProfile({ id: 'fresh' }, {});
  const result = await request(`/download/${second.id}?userId=replace`);
  expect(await listArchive(result.body)).toEqual(['fresh.json']);
});

async function prepareUser(userId: string) {
  const result = await request('/create?userId=' + userId, {
    method: 'POST',
    body: {
      userAgentsToTest: [
        {
          operatingSystemId: 'mac-os-14',
          browserId: 'chrome-120-0',
          string: 'Mozilla/5.0',
          pickTypes: [],
          usagePercent: { popular: 0, random: 0 },
        },
      ],
    },
  });
  expect(result.status).toBe(200);
  return '/activate/' + JSON.parse(result.body.toString()).assignments[0].id + '?userId=' + userId;
}

test('a concurrent activation is rejected and a superseded start is cleaned up', async () => {
  const path = await prepareUser('concurrent');
  let ready: (value: any) => void;
  let resume: () => void;
  const started = new Promise<any>(resolve => {
    ready = resolve;
  });
  const gate = new Promise<void>(resolve => {
    resume = resolve;
  });
  const original = collect.createSession;
  const spy = vi.spyOn(collect, 'createSession').mockImplementationOnce(async () => {
    const session = await original();
    ready(session);
    await gate;
    return session;
  });
  try {
    const first = request(path);
    const created = await started;
    expect((await request(path)).status).toBe(409);
    expect(spy).toHaveBeenCalledTimes(1);
    await prepareUser('concurrent');
    resume();
    expect((await first).status).toBe(409);
    expect(collect.getSession(created.id)).toBeUndefined();
  } finally {
    resume();
    spy.mockRestore();
  }
});

test('expiry releases stale activation data and allows a fresh start', async () => {
  const path = await prepareUser('expire');
  const first = JSON.parse((await request(path)).body.toString()).assignment;
  const session = collect.getSession(first.sessionId);
  await collect.deleteSession(session);
  session.onExpired();
  const next = JSON.parse((await request(path)).body.toString()).assignment;
  expect(next.sessionId).not.toBe(first.sessionId);
  session.onExpired();
  expect((await request(path)).status).not.toBe(200);
  await request('/finish?userId=expire');
});
