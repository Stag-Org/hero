import IAssignment from '@double-agent/collect-controller/interfaces/IAssignment';
import Config from '@double-agent/config';
import { promises as Fs } from 'fs';
import fetch from 'node-fetch';
import * as qs from 'querystring';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import publishDirectory from './publishDirectory';
import * as Tar from 'tar';

export { IAssignment };

export default class AssignmentsClient {
  private readonly baseUrl: string;
  private readonly token: string | undefined;

  constructor(readonly userId: string) {
    this.baseUrl = Config.runner.assignmentsHost;
    this.token = Config.runner.controllerToken;
  }

  async downloadAssignmentProfiles(assignmentId: string, filesDir: string): Promise<void> {
    await Fs.mkdir(filesDir, { recursive: true });
    await this.extract(`/download/${assignmentId}`, filesDir);
  }

  /**
   * Downloads the profiles of all this user's assignments into filesDir (individual/<id>/raw-data/..., and
   * overtime-<pickType>/<id>/...).
   */
  async downloadAll(filesDir: string, replaceBatch = false): Promise<void> {
    // Manual collections share an output tree with other users.
    if (!replaceBatch) {
      await Fs.mkdir(filesDir, { recursive: true });
      await this.extract('/download', filesDir);
      return;
    }
    await publishDirectory(filesDir, /^(individual|overtime-.+)$/, async staging => {
      await this.extract(`/download`, staging);
    });
  }

  private async extract(path: string, dir: string): Promise<void> {
    const source = await this.get<Readable>(path, { userId: this.userId });
    await pipeline(
      source,
      Tar.extract({
        cwd: dir,
        strict: true,
        preserveOwner: false,
      }) as unknown as NodeJS.WritableStream,
    );
  }

  async release(assignment: IAssignment): Promise<void> {
    await this.request(
      `/release/${assignment.id}`,
      { userId: this.userId },
      undefined,
      assignment.sessionId,
    );
  }

  async activate(assignmentId: string): Promise<IAssignment> {
    const result = await this.get<{ assignment: IAssignment }>(`/activate/${assignmentId}`, {
      userId: this.userId,
    });
    return result.assignment;
  }

  /**
   * Create and activate a single assignment. Its profiles stay with collect-controller until they are downloaded
   * (downloadAssignmentProfiles or downloadAll).
   */
  async createSingleUserAgentIdAssignment(userAgentId: string): Promise<IAssignment> {
    const { assignment } = await this.get<{ assignment: IAssignment }>('/', {
      userId: this.userId,
      userAgentId,
    });
    return assignment;
  }

  /**
   * Creates an assignment for each user agent in the file (and the over-time sessions). The file is read here and
   * its contents sent, so collect-controller can run on another machine.
   */
  async start(params: { userAgentsToTestPath: string }): Promise<IAssignment[]> {
    const userAgentsToTest = JSON.parse(await Fs.readFile(params.userAgentsToTestPath, 'utf8'));
    const result = await this.request<{ assignments: IAssignment[] }>(
      '/create',
      { userId: this.userId },
      { userAgentsToTest },
    );
    return result.assignments;
  }

  async finish(): Promise<void> {
    await this.get('/finish', { userId: this.userId });
  }

  private get<T>(path: string, params: any): Promise<T> {
    return this.request<T>(path, params);
  }

  private async request<T>(
    path: string,
    params: any,
    jsonBody?: any,
    sessionId?: string,
  ): Promise<T> {
    const paramStrs = qs.stringify(params as any);
    const headers: Record<string, string> = {};
    if (sessionId) headers['x-assignment-session'] = sessionId;
    if (this.token) headers.authorization = `Bearer ${this.token}`;
    if (jsonBody !== undefined) headers['content-type'] = 'application/json';

    const res = await fetch(`${this.baseUrl}${path}?${paramStrs}`, {
      method: jsonBody === undefined ? 'GET' : 'POST',
      headers,
      body: jsonBody === undefined ? undefined : JSON.stringify(jsonBody),
    });
    const contentType = res.headers.get('content-type');

    if (contentType === 'application/json') {
      const data = (await res.json()) as any;
      if (res.status >= 400) {
        throw new Error(data.message);
      }
      return data as T;
    }
    if (res.status >= 400) {
      throw new Error(`collect-controller answered ${res.status} to ${path}`);
    }

    return res.body as T;
  }
}
