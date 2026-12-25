import { ILogEntry, translateToPrintable } from '@stag-org/commons/lib/Logger';
import Callsite from '@stag-org/commons/lib/Callsite';
import * as Fs from 'fs';
import ILog, { IBoundLog, ILogData } from '@stag-org/commons/interfaces/ILog';
import { inspect } from 'util';
import env from './env';

let isDevtoolsLogging = false;
try {
  const envDebug = process.env.DEBUG ?? '';
  if (
    envDebug.includes('ulx:*') ||
    envDebug.includes('ulx*') ||
    envDebug === '*' ||
    envDebug.includes('devtools')
  ) {
    isDevtoolsLogging = true;
  }
} catch (e) {}

const logLevels = { stats: 0, info: 1, warn: 2, error: 3 } as const;
let logId = 0;
export default class TestLogger implements ILog {
  public static testNumber = 0;
  public readonly level = env.isLogDebug ? 'stats' : 'error';

  public readonly boundContext: any = {};
  private readonly module: string;

  constructor(
    readonly outPath: string,
    module: NodeModule,
    boundContext?: any,
  ) {
    this.module = module ? extractPathFromModule(module) : '';
    if (boundContext) this.boundContext = boundContext;
    if (this.module.includes('DevtoolsSessionLogger') && isDevtoolsLogging) {
      this.level = 'stats';
    }
  }

  public stats(action: string, data?: ILogData): number {
    return this.log('stats', action, data);
  }

  public info(action: string, data?: ILogData): number {
    return this.log('info', action, data);
  }

  public warn(action: string, data?: ILogData): number {
    return this.log('warn', action, data);
  }

  public error(action: string, data?: ILogData | { error: Error }): number {
    return this.log('error', action, data);
  }

  public flush(): void {
    // no-op
  }

  public createChild(module: any, boundContext?: any): ILog {
    return new TestLogger(this.outPath, module, boundContext);
  }

  protected log(level: ILogEntry['level'], action: string, data?: ILogData | any): number {
    let logData: Record<string, unknown> | undefined;
    let sessionId = this.boundContext.sessionId;
    let parentId: number | undefined;
    const mergedData = { ...data, context: this.boundContext };
    if (mergedData) {
      for (const [key, val] of Object.entries(mergedData)) {
        if (key === 'parentLogId') parentId = val as number;
        else if (key === 'sessionId') sessionId = val as string;
        else {
          logData ??= {};
          logData[key] = val;
        }
      }
    }
    logId += 1;
    const id = logId;
    const timestamp = new Date().toISOString();

    const { error, printData } = translateToPrintable(logData);

    const params = Object.keys(printData).length ? [printData] : [];
    if (error) params.push(error);

    Fs.appendFileSync(
      `${this.outPath}-${TestLogger.testNumber}.jsonl`,
      `${JSON.stringify({
        timestamp,
        level,
        path: this.module,
        action,
        params,
      })}\n`,
    );
    if (logLevels[level] >= logLevels[this.level]) {
      console.log(
        `${timestamp} ${level.toUpperCase()} [${this.module}] ${action}`,
        ...params.map(x => inspect(x, false, null, env.useLogColors)),
      );
    }
    return id;
  }

  public static forTest(module: NodeModule): IBoundLog {
    // under Vitest the entrypoint is its worker, the same for every test file: name the log for the test file
    const vitestExpect = (globalThis as { expect?: { getState?(): { testPath?: string } } }).expect;
    const entrypoint = vitestExpect?.getState?.().testPath ?? Callsite.getEntrypoint();
    // Vitest gives the test path with forward slashes on Windows too
    const path = entrypoint.split(/[/\\]/);
    const testName = path.slice(-3).join('-').replace('.test.js', '');

    if (!Fs.existsSync(env.dataDir)) Fs.mkdirSync(env.dataDir, { recursive: true });
    return new TestLogger(`${env.dataDir}/${testName}`, module) as IBoundLog;
  }
}

function extractPathFromModule(module: NodeModule): string {
  const fullPath = typeof module === 'string' ? module : module.filename || module.id || '';
  return fullPath
    .replace('.js', '')
    .replace('.ts', '')
    .replace(/^(.*)[/\\]agent[/\\](.+)$/, '$2')
    .replace(/^.*[/\\]build[/\\](.+)$/, '$1');
}
