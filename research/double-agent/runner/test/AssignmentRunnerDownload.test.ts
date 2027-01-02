import { existsSync, promises as Fs } from 'fs';
import { AddressInfo } from 'net';
import * as Os from 'os';
import * as Path from 'path';
import Config from '@double-agent/config';
import Server from '@double-agent/collect-controller/lib/Server';
import { PassThrough } from 'stream';
import AssignmentsClient from '../lib/AssignmentsClient';
import { writeUserAgentsToTest } from '../lib/collectUserAgentsToTest';
import AssignmentRunner from '../lib/AssignmentRunner';
import { IRunnerFactory } from '../interfaces/IRunnerFactory';

let tmpDir: string;

beforeAll(async () => {
  tmpDir = await Fs.mkdtemp(Path.join(Os.tmpdir(), 'da-runner-'));
});

afterAll(async () => {
  await Fs.rm(tmpDir, { recursive: true, force: true });
});

test('runs assignments with the token and downloads their profiles into its own folder', async () => {
  const token = 'runner-test-token-9a8b';
  const sessions = new Map<string, any>();
  const collect: any = {
    async createSession() {
      const session = {
        id: `session-${sessions.size + 1}`,
        requests: [],
        generatePages: () => ({}),
      };
      sessions.set(session.id, session);
      return session;
    },
    getSession: (id: string) => sessions.get(id),
    async deleteSession(session: any) {
      if (session) sessions.delete(session.id);
    },
    async shutdown() {},
  };
  const server = new Server(collect, 0, {
    token,
    host: '127.0.0.1',
    dataDir: Path.join(tmpDir, 'controller'),
  });
  await server.start();
  const { port } = (server as any).httpServer.address() as AddressInfo;
  const { assignmentsHost, controllerToken } = Config.runner;
  Config.runner.assignmentsHost = `http://127.0.0.1:${port}`;
  Config.runner.controllerToken = token;

  try {
    const userAgentsToTestPath = Path.join(tmpDir, 'userAgentsToTest.json');
    await Fs.writeFile(
      userAgentsToTestPath,
      JSON.stringify([
        {
          operatingSystemId: 'mac-os-14',
          browserId: 'chrome-120-0',
          string: 'Mozilla/5.0',
          pickTypes: [],
          usagePercent: { popular: 0, random: 0 },
        },
      ]),
    );
    const factory: IRunnerFactory = {
      runnerId: () => 'test',
      startFactory: async () => undefined,
      stopFactory: async () => undefined,
      spawnRunner: async () => ({
        async run(assignment) {
          sessions
            .get(assignment.sessionId)
            .onSavePluginProfile({ id: 'http-basic-headers' }, { data: { a: 1 } });
        },
        async stop() {},
      }),
    };
    const outDir = Path.join(tmpDir, 'out');
    const stale = Path.join(outDir, 'individual', 'obsolete');
    await Fs.mkdir(stale, { recursive: true });
    const batch = new AssignmentRunner(factory, userAgentsToTestPath, outDir, 1);
    batch.beforeFinishFn = async () => {
      expect(sessions.size).toBe(0);
    };
    await batch.run();

    expect(existsSync(stale)).toBe(false);
    const assignmentDir = Path.join(outDir, 'individual', 'mac-os-14--chrome-120-0');
    expect(existsSync(Path.join(assignmentDir, 'raw-data', 'http-basic-headers.json'))).toBe(true);
    expect(existsSync(Path.join(assignmentDir, 'assignment.json'))).toBe(true);
    // finished: nothing is left with collect-controller
    expect(await Fs.readdir(Path.join(tmpDir, 'controller'))).toEqual([]);
  } finally {
    Config.runner.assignmentsHost = assignmentsHost;
    Config.runner.controllerToken = controllerToken;
    await server.close();
  }
});

test('an interrupted response rejects and preserves the last completed batch', async () => {
  const client = new AssignmentsClient('broken');
  const out = Path.join(tmpDir, 'rollback');
  await Fs.mkdir(out);
  await Fs.writeFile(Path.join(out, 'last'), 'complete');
  const input = new PassThrough();
  vi.spyOn(client as any, 'get').mockImplementation(async () => {
    setImmediate(() => {
      input.write(Buffer.alloc(20));
      input.destroy(new Error('interrupted'));
    });
    return input;
  });
  await expect(client.downloadAll(out, true)).rejects.toThrow(/interrupted/);
  expect(await Fs.readFile(Path.join(out, 'last'), 'utf8')).toBe('complete');
});
test('empty browser selection preserves the prior assignment list', async () => {
  const path = Path.join(tmpDir, 'selected');
  await Fs.writeFile(path + '.json', 'previous');
  await expect(writeUserAgentsToTest({ browserIds: [] }, path)).rejects.toThrow();
  expect(await Fs.readFile(path + '.json', 'utf8')).toBe('previous');
});
