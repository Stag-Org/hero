import Collect from '@double-agent/collect';
import Plugin from '@double-agent/collect/lib/Plugin';
import Session from '@double-agent/collect/lib/Session';
import Config from '@double-agent/config';
import IUserAgentToTest, {
  UserAgentToTestPickType,
} from '@double-agent/config/interfaces/IUserAgentToTest';
import { createHash, timingSafeEqual, randomUUID } from 'crypto';
import { createWriteStream, promises as Fs } from 'fs';
import * as http from 'http';
import { isIP } from 'net';
import * as Os from 'os';
import * as Path from 'path';
import { pathToRegexp } from 'path-to-regexp';
import { PassThrough } from 'stream';
import { pipeline } from 'stream/promises';
import * as Tar from 'tar';
import * as url from 'url';
import { createGzip, gzipSync } from 'zlib';
import IAssignment, { AssignmentType } from '../interfaces/IAssignment';
import buildAllAssignments from './buildAllAssignments';
import buildAssignment from './buildAssignment';

interface IRequestParams {
  userId: string;
  userAgentId?: string;
  assignmentId?: string;
}

interface IActiveUser {
  folder?: string;
  id: string;
  assignmentsById: Map<string, IAssignment>;
  isBasic?: boolean;
  // files being written: downloads and deletes wait for them
  pendingWrites: Set<Promise<void>>;
  latest: Map<string, Promise<void>>;
  failures: Map<string, Error>;
}

export interface IServerOptions {
  // every request must send it as "Authorization: Bearer <token>". Default: DA_CONTROLLER_TOKEN
  token?: string;
  // the address to listen on. Default: DA_CONTROLLER_LISTEN_HOST, else every interface when there is a token and
  // 127.0.0.1 when there isn't
  host?: string;
  // where profiles are written, one folder per user id. Use a new directory for each controller.
  dataDir?: string;
}

// user ids name folders: letters, digits, - and _
const userIdPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;
// an assignment id is a user id, or "<pickType>-<n>:<userAgentId>" for an over-time session
const assignmentIdPattern = /^[A-Za-z0-9][A-Za-z0-9_:-]{0,199}$/;
const maxRequestBodyBytes = 10 * 1024 * 1024;
const MB = 1028 * 1028;
// a gzipped tar archive with no files: two empty 512-byte blocks
const emptyTarGz = gzipSync(Buffer.alloc(1024));

export default class Server {
  private readonly activeUsersById = new Map<string, IActiveUser>();
  private readonly collect: Collect;
  private readonly httpServer: http.Server;
  private readonly httpServerPort: number;
  private readonly routeMetaByRegexp: Map<RegExp, any> = new Map();
  private readonly tokenDigest: Buffer | null;
  private readonly host: string | undefined;
  private readonly starting = new WeakSet<IAssignment>();
  private readonly history = new WeakMap<IAssignment, Session['requests']>();
  private readonly dataDir: string;
  private realDataDir: string;
  private favicon: Buffer;

  private readonly endpointsByRoute = {
    '/': this.createBasicAssignment.bind(this),
    '/create': this.createAssignments.bind(this),
    '/activate/:assignmentId': this.activateAssignment.bind(this),
    '/release/:assignmentId': this.releaseAssignment.bind(this),
    '/download': this.downloadAll.bind(this),
    '/download/:assignmentId': this.downloadAssignmentProfiles.bind(this),
    '/finish': this.finishAssignments.bind(this),
    '/favicon.ico': this.sendFavicon.bind(this),
  };

  constructor(collect: Collect, httpServerPort: number, options: IServerOptions = {}) {
    this.collect = collect;
    this.httpServerPort = httpServerPort;
    const token = options.token ?? Config.collect.controllerToken ?? '';
    this.tokenDigest = token ? sha256(token) : null;
    this.host =
      options.host ?? Config.collect.controllerListenHost ?? (token ? undefined : '127.0.0.1');
    this.dataDir = Path.resolve(
      options.dataDir ?? Path.join(Os.tmpdir(), 'double-agent-' + randomUUID()),
    );
    this.httpServer = new http.Server(this.handleRequest.bind(this));

    Object.keys(this.endpointsByRoute).forEach(route => {
      const keys = [];
      const regexp = pathToRegexp(route, keys);
      this.routeMetaByRegexp.set(regexp, { route, keys });
    });
  }

  public async start(): Promise<void> {
    if (!this.tokenDigest && !isLoopback(this.host)) {
      throw new Error(
        `collect-controller needs DA_CONTROLLER_TOKEN to listen on ${this.host || 'every interface'}. ` +
          'Set it, or listen on a loopback address (DA_CONTROLLER_LISTEN_HOST=127.0.0.1).',
      );
    }
    await this.prepareDataDir();
    await new Promise<void>((resolve, reject) => {
      this.httpServer.once('error', reject);
      this.httpServer.listen(this.httpServerPort, this.host, () => {
        this.httpServer.off('error', reject);
        this.httpServer.on('error', error => console.log('collect-controller error', error));
        resolve();
      });
    });
    if (!this.tokenDigest) {
      console.log(
        'collect-controller listens on %s only: set DA_CONTROLLER_TOKEN to take requests from other machines',
        this.host,
      );
    }
  }

  public async close(): Promise<void> {
    this.httpServer.close();
    await this.collect.shutdown();
  }

  private async handleRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    try {
      await this.routeRequest(req, res);
    } catch (error) {
      console.log('ERROR answering %s', String(req.url).replace(/\n|\r/g, ''), error);
      if (res.headersSent) res.destroy();
      else sendJson(res, { message: 'Internal Server Error' }, 500);
    }
  }

  private async routeRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const requestUrl = url.parse(req.url, true);

    console.log('Assignment %s', `${req.headers.host}${req.url}`);

    if (!this.isAuthorized(req)) {
      return sendJson(
        res,
        {
          message:
            'Send the collect-controller token: "Authorization: Bearer <DA_CONTROLLER_TOKEN>"',
        },
        401,
      );
    }

    const { query } = requestUrl;
    if (query.dataDir !== undefined || query.userAgentsToTestPath !== undefined) {
      return sendJson(
        res,
        {
          message:
            'dataDir and userAgentsToTestPath are not accepted: download the profiles (/download), and POST the user agents to test to /create',
        },
        400,
      );
    }

    let endpoint;
    const params = {} as IRequestParams;
    if (typeof query.userId === 'string') params.userId = query.userId;
    if (typeof query.userAgentId === 'string') params.userAgentId = query.userAgentId;

    // match endpoint and pull from url parameters
    for (const [regexp, meta] of this.routeMetaByRegexp.entries()) {
      const matches = requestUrl.pathname.match(regexp);
      if (matches) {
        endpoint = this.endpointsByRoute[meta.route];
        meta.keys.forEach((key, index) => {
          params[key.name] = matches[index + 1];
        });
        break;
      }
    }

    if (!endpoint) {
      return sendJson(res, { message: 'Not Found' }, 404);
    }
    if (params.userId !== undefined && !userIdPattern.test(params.userId)) {
      return sendJson(
        res,
        {
          message:
            'A userId has 1 to 100 letters, digits, - and _, and starts with a letter or digit',
        },
        400,
      );
    }
    if (params.assignmentId !== undefined && !assignmentIdPattern.test(params.assignmentId)) {
      return sendJson(res, { message: 'Invalid assignmentId' }, 400);
    }

    await endpoint(req, res, params);
  }

  private isAuthorized(req: http.IncomingMessage): boolean {
    if (!this.tokenDigest) return true;
    const match = /^Bearer (.+)$/.exec(req.headers.authorization ?? '');
    // both sides are hashed to the same length, so the comparison takes the same time for any token
    const isMatch = timingSafeEqual(sha256(match?.[1] ?? ''), this.tokenDigest);
    return isMatch && !!match;
  }

  private async sendFavicon(_, res: http.ServerResponse): Promise<void> {
    this.favicon ??= await Fs.readFile(`${__dirname}/../public/favicon.ico`);

    res.writeHead(200, { 'Content-Type': 'image/x-icon' });
    res.end(this.favicon);
  }

  private async createBasicAssignment(
    _,
    res: http.ServerResponse,
    params: IRequestParams,
  ): Promise<void> {
    const { userId } = params;
    if (!userId)
      return sendJson(res, { message: 'Please provide a userId header or query param' }, 500);

    const activeScraper = createActiveUser(userId);
    activeScraper.isBasic = true;
    await this.replaceUser(activeScraper);

    const assignment = buildAssignment(userId, 0, params.userAgentId);
    activeScraper.assignmentsById = new Map([[assignment.id, assignment]]);

    params.assignmentId = assignment.id.toString();
    await this.activateAssignment(_, res, params);
  }

  private async createAssignments(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    params: IRequestParams,
  ): Promise<void> {
    console.log('CREATE ASSIGNMENT');
    const { userId } = params;
    if (!userId) {
      return sendJson(res, { message: 'Please provide a userId header or query param' }, 500);
    }
    if (req.method !== 'POST') {
      return sendJson(
        res,
        { message: 'POST the user agents to test as JSON: { "userAgentsToTest": [...] }' },
        405,
      );
    }

    const body = await readJsonBody(req, maxRequestBodyBytes);
    if ('error' in body) return sendJson(res, { message: body.error }, body.status);
    const userAgentsToTest = body.value?.userAgentsToTest as IUserAgentToTest[];
    const invalid = findInvalidUserAgentToTest(userAgentsToTest);
    if (invalid) return sendJson(res, { message: invalid }, 400);

    const activeScraper = createActiveUser(userId);
    for (const assignment of await buildAllAssignments(userAgentsToTest)) {
      if (activeScraper.assignmentsById.has(assignment.id))
        return sendJson(res, { message: 'Duplicate assignment ID' }, 400);
      activeScraper.assignmentsById.set(assignment.id, assignment);
    }
    await this.replaceUser(activeScraper);

    const assignments = [...activeScraper.assignmentsById.values()].map(assignment => {
      return { ...assignment, pagesByPlugin: undefined };
    });

    sendJson(res, { assignments });
  }

  private async replaceUser(next: IActiveUser): Promise<void> {
    const previous = this.activeUsersById.get(next.id);
    this.activeUsersById.set(next.id, next);
    if (previous) {
      next.folder = next.id + '.' + randomUUID();
      for (const assignment of previous.assignmentsById.values()) {
        if (!assignment.sessionId) continue;
        const session = this.collect.getSession(assignment.sessionId);
        if (session) await this.collect.deleteSession(session);
      }
      while (previous.pendingWrites.size) await Promise.all([...previous.pendingWrites]);
      await Fs.rm(await this.userPath(previous), { recursive: true, force: true });
    }
    if (this.activeUsersById.get(next.id) !== next) throw new Error('Collection superseded');
  }

  private async activateAssignment(
    _,
    res: http.ServerResponse,
    params: IRequestParams,
  ): Promise<void> {
    const { userId, assignmentId } = params;
    if (!userId) {
      return sendJson(res, { message: 'Please provide a userId header or query param' }, 500);
    }
    if (!assignmentId) {
      return sendJson(res, { message: 'Please provide a assignmentId header or query param' }, 500);
    }

    const activeScraper = this.activeUsersById.get(userId);
    const assignment = activeScraper?.assignmentsById.get(assignmentId);
    if (!assignment) return sendJson(res, { message: 'Assignment not found' }, 500);
    if (this.starting.has(assignment))
      return sendJson(res, { message: 'Assignment is starting' }, 409);
    if (assignment.sessionId && this.collect.getSession(assignment.sessionId))
      return sendJson(res, { message: 'Assignment already activated' }, 500);

    this.starting.add(assignment);
    try {
      const session = await this.collect.createSession(
        assignment.type,
        assignment.userAgentId,
        assignment.userAgentString,
      );
      // A replacement or finish can win while the listeners are starting.
      if (
        this.activeUsersById.get(userId) !== activeScraper ||
        activeScraper.assignmentsById.get(assignmentId) !== assignment
      ) {
        await this.collect.deleteSession(session);
        return sendJson(res, { message: 'Assignment superseded' }, 409);
      }
      try {
        assignment.pagesByPlugin = session.generatePages();
      } catch (error) {
        await this.collect.deleteSession(session);
        throw error;
      }
      assignment.sessionId = session.id;
      this.history.set(assignment, session.requests);
      session.onExpired = () => {
        if (assignment.sessionId !== session.id) return;
        delete assignment.sessionId;
        delete assignment.pagesByPlugin;
        // Request history remains available for download until replacement or finish.
      };

      session.onSavePluginProfile = (plugin: Plugin, data: any, filenameSuffix: string) => {
        if (
          this.activeUsersById.get(userId) !== activeScraper ||
          assignment.sessionId !== session.id
        )
          return;
        const filename = `${plugin.id}${filenameSuffix ? `--${filenameSuffix}` : ''}`;
        this.saveFile(
          activeScraper,
          [...assignmentDirParts(assignment), 'raw-data'],
          `${filename}.json`,
          data,
        );
      };

      sendJson(res, { assignment });
    } finally {
      this.starting.delete(assignment);
    }
  }

  // Stop the assigned listeners without discarding the batch download. A late
  // completion from a previous activation must never stop its replacement.
  private async releaseAssignment(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    params: IRequestParams,
  ): Promise<void> {
    const assignment = this.activeUsersById
      .get(params.userId)
      ?.assignmentsById.get(params.assignmentId);
    if (!assignment) return sendJson(res, { message: 'Assignment not found' }, 404);
    if (assignment.sessionId) {
      if (req.headers['x-assignment-session'] !== assignment.sessionId)
        return sendJson(res, { message: 'Activation changed' }, 409);
      const session = this.collect.getSession(assignment.sessionId);
      delete assignment.sessionId;
      delete assignment.pagesByPlugin;
      await this.collect.deleteSession(session);
    }
    sendJson(res, { released: true });
  }

  private async downloadAssignmentProfiles(
    _,
    res: http.ServerResponse,
    params: Pick<IRequestParams, 'userId' | 'assignmentId'>,
  ): Promise<void> {
    const { userId, assignmentId } = params;
    if (!userId)
      return sendJson(res, { message: 'Please provide a userId header or query param' }, 500);
    if (!assignmentId)
      return sendJson(res, { message: 'Please provide a assignmentId header or query param' }, 500);

    const activeScraper = this.activeUsersById.get(userId);
    const assignment = activeScraper?.assignmentsById.get(assignmentId);
    if (!assignment) return sendJson(res, { message: 'Assignment not found' }, 500);

    this.saveMetaFiles(activeScraper, assignment, this.collect.getSession(assignment.sessionId));
    await waitForWrites(activeScraper, assignment.id);
    const session = this.collect.getSession(assignment.sessionId);
    try {
      const profilesDir = await this.userPath(
        activeScraper,
        ...assignmentDirParts(assignment),
        'raw-data',
      );
      await pipeDirToStream(profilesDir, res);
    } catch (error) {
      console.error('ERROR sending the profiles of %s', assignmentId, error);
      res.destroy();
      // Keep the session and files available for a retry.
      return;
    }
    await this.collect.deleteSession(session);
    // only this assignment is done: the user's others can still be downloaded (#234)
    activeScraper.assignmentsById.delete(assignmentId);
    const isLastAssignment = activeScraper.assignmentsById.size === 0;
    if (isLastAssignment && this.activeUsersById.get(userId) === activeScraper)
      this.activeUsersById.delete(userId);
    await waitForWrites(activeScraper, assignment.id);
    // what was sent stays on this machine no longer; once the user is gone, nothing can download the rest
    const removePath = isLastAssignment
      ? await this.userPath(activeScraper)
      : await this.userPath(activeScraper, ...assignmentDirParts(assignment));
    await Fs.rm(removePath, { recursive: true, force: true }).catch(error =>
      console.error('ERROR removing the profiles of %s', assignmentId, error),
    );
  }

  private async downloadAll(
    _,
    res: http.ServerResponse,
    params: Pick<IRequestParams, 'userId'>,
  ): Promise<void> {
    const { userId } = params;
    if (!userId) return sendJson(res, { message: 'Please provide a userId query param' }, 500);

    const activeScraper = this.activeUsersById.get(userId);
    if (!activeScraper) {
      return sendJson(res, { message: `No assignments were found for ${userId}` }, 404);
    }
    for (const assignment of activeScraper.assignmentsById.values()) {
      this.saveMetaFiles(activeScraper, assignment, this.collect.getSession(assignment.sessionId));
    }
    await waitForWrites(activeScraper);

    try {
      await pipeDirToStream(await this.userPath(activeScraper), res);
    } catch (error) {
      console.error('ERROR sending the profiles of %s', userId, error);
      res.destroy();
    }
  }

  private async finishAssignments(
    _,
    res: http.ServerResponse,
    params: Pick<IRequestParams, 'userId'>,
  ): Promise<void> {
    const { userId } = params;
    if (!userId)
      return sendJson(res, { message: 'Please provide a userId header or query param' }, 500);

    const activeScraper = this.activeUsersById.get(userId);
    if (!activeScraper) {
      return sendJson(res, { message: `No assignments were found for ${userId}` }, 500);
    }
    console.log('Finish assignments %s', `${userId}`);

    for (const assignment of activeScraper.assignmentsById.values()) {
      const session = this.collect.getSession(assignment.sessionId);
      await this.collect.deleteSession(session);
    }
    if (this.activeUsersById.get(userId) === activeScraper) this.activeUsersById.delete(userId);

    // the profiles were downloaded (/download): nothing stays on this machine
    await waitForWrites(activeScraper);
    await Fs.rm(await this.userPath(activeScraper), { recursive: true, force: true });

    sendJson(res, { finished: true });
  }

  private saveMetaFiles(
    activeScraper: IActiveUser,
    assignment: IAssignment,
    session?: Session,
  ): void {
    const dirParts = assignmentDirParts(assignment);
    this.saveFile(activeScraper, dirParts, 'assignment.json', assignment);
    // when each page was requested, for how fast a scraper goes over time (paths only: no addresses or hosts)
    const history = session?.requests ?? this.history.get(assignment);
    if (history?.length) {
      this.saveFile(
        activeScraper,
        dirParts,
        'requests.json',
        history.map(x => ({
          time: x.time,
          path: new URL(x.url, 'https://x').pathname,
          resourceType: x.resourceType,
        })),
      );
    }

    // TODO: We need to save session.json but without the DOM export (and other unneeded data) -- too large
    // this.saveFile(baseDirPath, 'session.json', session.toJSON());
  }

  private saveFile(
    activeScraper: IActiveUser,
    dirParts: string[],
    fileName: string,
    data: any,
  ): void {
    const key = JSON.stringify([...dirParts, fileName]);
    const prior = activeScraper.latest.get(key) ?? Promise.resolve();
    let json: string;
    try {
      json = JSON.stringify(data, null, 2);
      if (json === undefined) throw new Error('No profile data');
    } catch (error) {
      activeScraper.latest.delete(key);
      activeScraper.failures.set(key, error as Error);
      return;
    }
    const write = prior
      .then(() => this.writeFile(activeScraper, dirParts, fileName, json))
      .then(
        () => {
          if (activeScraper.latest.get(key) === write) activeScraper.failures.delete(key);
        },
        error => {
          activeScraper.failures.set(key, error);
        },
      );
    activeScraper.pendingWrites.add(write);
    activeScraper.latest.set(key, write);
    void write.then(() => {
      activeScraper.pendingWrites.delete(write);
      if (activeScraper.latest.get(key) === write) activeScraper.latest.delete(key);
    });
  }

  private async writeFile(
    activeScraper: IActiveUser,
    dirParts: string[],
    fileName: string,
    json: string,
  ): Promise<void> {
    const dirPath = await this.userPath(activeScraper, ...dirParts);
    // only this user can read the profiles
    await Fs.mkdir(dirPath, { recursive: true, mode: 0o700 });
    await this.userPath(activeScraper, ...dirParts);

    // greater than 1mb
    if (Buffer.byteLength(json) > 1 * MB) fileName += '.gz';
    const filePath = Path.resolve(dirPath, fileName);
    assertInside(dirPath, filePath);
    const staging = Path.join(dirPath, '.' + randomUUID());
    const compressed = fileName.endsWith('.gz');
    try {
      if (compressed)
        await pipeline(
          new PassThrough().end(json),
          createGzip(),
          createWriteStream(staging, { flags: 'wx', mode: 0o600 }),
        );
      else await Fs.writeFile(staging, json, { flag: 'wx', mode: 0o600 });
      await Fs.rename(staging, filePath);
      await Fs.rm(compressed ? filePath.slice(0, -3) : filePath + '.gz', { force: true });
    } finally {
      await Fs.rm(staging, { force: true });
    }
    console.log(`SAVED ${filePath}`);
  }

  // A path in the user's folder. Refuses one outside the data folder, also when links in it point elsewhere.
  private async userPath(activeScraper: IActiveUser, ...parts: string[]): Promise<string> {
    const root = this.realDataDir ?? this.dataDir;
    const path = Path.resolve(root, activeScraper.folder ?? activeScraper.id, ...parts);
    assertInside(root, path);
    const realPath = await Fs.realpath(path).catch(() => null);
    if (realPath) assertInside(root, realPath);
    return path;
  }

  // Only a newly created folder belongs to this controller.
  private async prepareDataDir(): Promise<void> {
    await Fs.mkdir(Path.dirname(this.dataDir), { recursive: true });
    await Fs.mkdir(this.dataDir, { mode: 0o700 });
    const stats = await Fs.lstat(this.dataDir);
    if (!stats.isDirectory() || (process.getuid && stats.uid !== process.getuid())) {
      throw new Error(`${this.dataDir} must be a folder that this user owns`);
    }
    await Fs.chmod(this.dataDir, 0o700);
    this.realDataDir = await Fs.realpath(this.dataDir);
  }
}

function createActiveUser(id: string): IActiveUser {
  return {
    id,
    assignmentsById: new Map(),
    pendingWrites: new Set(),
    latest: new Map(),
    failures: new Map(),
  };
}

async function waitForWrites(activeScraper: IActiveUser, assignmentId?: string): Promise<void> {
  // a write can start while others finish
  while (activeScraper.pendingWrites.size) await Promise.all([...activeScraper.pendingWrites]);
  if (
    [...activeScraper.failures.keys()].some(
      key => !assignmentId || JSON.parse(key)[1] === assignmentId,
    )
  )
    throw new Error('Profile persistence failed');
}

function sha256(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

function isLoopback(host: string | undefined): boolean {
  if (!host) return false;
  if (host === 'localhost' || host === '::1') return true;
  const ipv4 = host.replace(/^::ffff:/, '');
  return isIP(ipv4) === 4 && ipv4.startsWith('127.');
}

function assertInside(root: string, path: string): void {
  if (path !== root && !path.startsWith(`${root}${Path.sep}`)) {
    throw new Error(`${path} is outside ${root}`);
  }
}

function isId(value: unknown): boolean {
  return typeof value === 'string' && userIdPattern.test(value);
}

function findInvalidUserAgentToTest(userAgentsToTest: unknown): string | null {
  if (!Array.isArray(userAgentsToTest) || !userAgentsToTest.length) {
    return 'userAgentsToTest must be a list of user agents';
  }
  const pickTypes = Object.values(UserAgentToTestPickType) as string[];
  for (const userAgent of userAgentsToTest) {
    if (!userAgent || typeof userAgent !== 'object') return 'Each user agent to test is an object';
    if (!isId(userAgent.operatingSystemId) || !isId(userAgent.browserId)) {
      return 'operatingSystemId and browserId have letters, digits, - and _';
    }
    if (typeof userAgent.string !== 'string') return 'Each user agent to test needs its string';
    if (
      !Array.isArray(userAgent.pickTypes) ||
      userAgent.pickTypes.some(x => !pickTypes.includes(x))
    ) {
      return `pickTypes may hold ${pickTypes.join(' and ')}`;
    }
    const usage = userAgent.usagePercent;
    if (!usage || typeof usage !== 'object' || pickTypes.some(x => !Number.isFinite(usage[x]))) {
      return `usagePercent needs a number for ${pickTypes.join(' and ')}`;
    }
  }
  return null;
}

// Reads a JSON body of at most maxBytes. A larger one is read to its end and dropped, so the caller gets the answer.
function readJsonBody(
  req: http.IncomingMessage,
  maxBytes: number,
): Promise<{ value: any } | { error: string; status: number }> {
  return new Promise(resolve => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size <= maxBytes) chunks.push(chunk);
      else chunks.length = 0;
    });
    req.once('end', () => {
      if (size > maxBytes) {
        resolve({ error: `The body is over ${maxBytes} bytes`, status: 413 });
        return;
      }
      try {
        resolve({ value: JSON.parse(Buffer.concat(chunks).toString('utf8')) });
      } catch {
        resolve({ error: 'The body is not JSON', status: 400 });
      }
    });
    req.once('error', () => resolve({ error: 'The body could not be read', status: 400 }));
  });
}

function sendJson(res: http.ServerResponse, json: any, status = 200): void {
  res.writeHead(status, {
    'content-type': 'application/json',
  });
  res.end(JSON.stringify(json));
}

function assignmentDirParts(assignment: IAssignment): string[] {
  const isIndividual = assignment.type === AssignmentType.Individual;
  const folder = (
    isIndividual ? assignment.type : `${assignment.type}-${assignment.pickType}`
  ).toLowerCase();
  return [folder, assignment.id];
}

async function pipeDirToStream(dirPath: string, res: http.ServerResponse): Promise<void> {
  const entries = (
    await Fs.readdir(dirPath).catch(error => {
      if (error.code === 'ENOENT') return [] as string[];
      throw error;
    })
  ).filter(x => !x.startsWith('.'));
  res.writeHead(200, { 'content-type': 'application/gzip' });
  if (!entries.length) {
    await pipeline(new PassThrough().end(emptyTarGz), res);
    return;
  }
  await pipeline(
    Tar.create(
      {
        gzip: true,
        cwd: dirPath,
        portable: true,
        filter: path => !path.startsWith('.'),
      },
      entries,
    ),
    res,
  );
}
