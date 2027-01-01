import { Database as SqliteDatabase } from 'better-sqlite3';
import IViewport from '@stag-org/unblocked-specification/agent/browser/IViewport';
import SqliteTable from '@stag-org/commons/lib/SqliteTable';
import IDeviceProfile from '@stag-org/unblocked-specification/plugin/IDeviceProfile';
import ISessionCreateOptions from '@stag-org/hero-interfaces/ISessionCreateOptions';
import IHeroMeta from '@stag-org/hero-interfaces/IHeroMeta';
import TypeSerializer from '@stag-org/commons/lib/TypeSerializer';
import IScriptInvocationMeta from '@stag-org/hero-interfaces/IScriptInvocationMeta';

export default class SessionTable extends SqliteTable<ISessionRecord> {
  // set by insert(), or read back from the record by getHeroMeta()
  private id?: string;
  private heroMeta: IHeroMeta | null = null;

  constructor(db: SqliteDatabase) {
    super(
      db,
      'Session',
      [
        ['id', 'TEXT', 'NOT NULL PRIMARY KEY'],
        ['name', 'TEXT'],
        ['browserName', 'TEXT'],
        ['browserFullVersion', 'TEXT'],
        ['operatingSystemName', 'TEXT'],
        ['operatingSystemVersion', 'TEXT'],
        ['renderingEngine', 'TEXT'],
        ['renderingEngineVersion', 'TEXT'],
        ['windowNavigatorPlatform', 'TEXT'],
        ['uaClientHintsPlatformVersion', 'TEXT'],
        ['startDate', 'INTEGER'],
        ['closeDate', 'INTEGER'],
        ['scriptProductId', 'TEXT'],
        ['scriptVersion', 'TEXT'],
        ['scriptRunId', 'TEXT'],
        ['scriptRuntime', 'TEXT'],
        ['workingDirectory', 'TEXT'],
        ['scriptEntrypoint', 'TEXT'],
        ['scriptEntrypointFunction', 'TEXT'],
        ['scriptExecPath', 'TEXT'],
        ['scriptExecArgv', 'TEXT'],
        ['userAgentString', 'TEXT'],
        ['viewport', 'TEXT'],
        ['deviceProfile', 'TEXT'],
        ['timezoneId', 'TEXT'],
        ['locale', 'TEXT'],
        ['publicIp', 'TEXT'],
        ['proxyIp', 'TEXT'],
        ['createSessionOptions', 'TEXT'],
        ['sessionTokenHash', 'TEXT'],
      ],
      true,
    );
  }

  public getHeroMeta(): IHeroMeta {
    if (this.heroMeta) return this.heroMeta;
    const record = this.get();
    if (!record) throw new Error('This session database has no session record');
    const {
      id: sessionId,
      proxyIp,
      publicIp,
      createSessionOptions,
      name,
      viewport,
      locale,
      timezoneId,
      userAgentString,
      operatingSystemName,
      uaClientHintsPlatformVersion,
      windowNavigatorPlatform,
      operatingSystemVersion,
      browserName,
      browserFullVersion,
      renderingEngine,
      renderingEngineVersion,
    } = record;

    this.id ??= sessionId;
    this.heroMeta = <IHeroMeta>{
      sessionId,
      ...createSessionOptions,
      viewport,
      locale,
      timezoneId,
      sessionName: name,
      upstreamProxyIpMask: {
        proxyIp,
        publicIp,
      },
      renderingEngine,
      renderingEngineVersion,
      userAgentString,
      operatingSystemName,
      uaClientHintsPlatformVersion,
      windowNavigatorPlatform,
      operatingSystemVersion,
      browserName,
      browserFullVersion,
    };
    return this.heroMeta;
  }

  public insert(
    configuration: IHeroMeta,
    startDate: number,
    scriptInvocationMeta: IScriptInvocationMeta | undefined,
    deviceProfile: IDeviceProfile | undefined,
    createSessionOptions: Omit<ISessionCreateOptions, keyof IHeroMeta>,
    sessionTokenHash?: string,
  ): void {
    this.heroMeta = null;
    this.id = configuration.sessionId;
    const record = [
      configuration.sessionId,
      configuration.sessionName,
      configuration.browserName,
      configuration.browserFullVersion,
      configuration.operatingSystemName,
      configuration.operatingSystemVersion,
      configuration.renderingEngine,
      configuration.renderingEngineVersion,
      configuration.windowNavigatorPlatform,
      configuration.uaClientHintsPlatformVersion,
      startDate,
      null,
      scriptInvocationMeta?.productId,
      scriptInvocationMeta?.version,
      scriptInvocationMeta?.runId,
      scriptInvocationMeta?.runtime,
      scriptInvocationMeta?.workingDirectory,
      scriptInvocationMeta?.entrypoint,
      scriptInvocationMeta?.entryFunction,
      scriptInvocationMeta?.execPath,
      scriptInvocationMeta?.execArgv ? JSON.stringify(scriptInvocationMeta.execArgv) : null,
      configuration.userAgentString,
      JSON.stringify(configuration.viewport),
      TypeSerializer.stringify(deviceProfile),
      configuration.timezoneId,
      configuration.locale,
      configuration.upstreamProxyIpMask?.publicIp,
      configuration.upstreamProxyIpMask?.proxyIp,
      TypeSerializer.stringify(createSessionOptions),
      sessionTokenHash ?? null,
    ];
    this.insertNow(record);
  }

  public updateConfiguration(configuration: IHeroMeta): void {
    const toUpdate = {
      viewport: JSON.stringify(configuration.viewport),
      timezoneId: configuration.timezoneId,
      locale: configuration.locale,
      publicIp: configuration.upstreamProxyIpMask?.publicIp,
      proxyIp: configuration.upstreamProxyIpMask?.proxyIp,
    };
    this.heroMeta = null;

    this.db
      .prepare(
        `UPDATE ${this.tableName} SET viewport=:viewport, timezoneId=:timezoneId, locale=:locale, publicIp=:publicIp, proxyIp=:proxyIp WHERE rowid=(SELECT max(rowid) FROM Session WHERE id=?)`,
      )
      .run(this.id, toUpdate);
    if (this.insertCallbackFn) this.insertCallbackFn([]);
  }

  public close(closeDate: number): void {
    const values = [closeDate, this.id];
    const fields = ['closeDate'];
    const sql = `UPDATE ${this.tableName} SET ${fields.map(n => `${n}=?`).join(', ')} WHERE rowid=(SELECT max(rowid) FROM Session WHERE id=?)`;
    this.db.prepare(sql).run(...values);
    if (this.insertCallbackFn) this.insertCallbackFn([]);
  }

  public get(): ISessionRecord | null {
    // Older recordings can have multiple rows for an id. Only the newest is current.
    // the JSON columns come back as strings and are parsed in place below
    const row = this.db
      .prepare(`select * from ${this.tableName} ORDER BY rowid DESC LIMIT 1`)
      .get() as
      | (Omit<
          ISessionRecord,
          'createSessionOptions' | 'viewport' | 'deviceProfile' | 'scriptExecArgv'
        > & {
          createSessionOptions: string;
          viewport: string | null;
          deviceProfile: string | null;
          scriptExecArgv: string | null;
        })
      | undefined;
    if (!row) return null;
    // JSON.parse('undefined') throws, so an empty column stays undefined
    return {
      ...row,
      createSessionOptions: TypeSerializer.parse(row.createSessionOptions),
      viewport: row.viewport ? JSON.parse(row.viewport) : undefined,
      deviceProfile: row.deviceProfile ? TypeSerializer.parse(row.deviceProfile) : undefined,
      scriptExecArgv: JSON.parse(row.scriptExecArgv ?? '[]'),
    };
  }
}

export interface ISessionRecord {
  id: string;
  name: string;
  renderingEngine: string;
  renderingEngineVersion: string;
  browserName: string;
  browserFullVersion: string;
  operatingSystemName: string;
  operatingSystemVersion: string;
  startDate: number;
  closeDate: number;
  scriptProductId: string;
  scriptVersion: string;
  scriptRunId: string;
  scriptRuntime: string;
  workingDirectory: string;
  scriptEntrypoint: string;
  scriptEntrypointFunction: string;
  scriptExecPath: string;
  scriptExecArgv: string[];
  userAgentString: string;
  windowNavigatorPlatform: string;
  uaClientHintsPlatformVersion: string;
  viewport?: IViewport;
  timezoneId: string;
  locale: string;
  publicIp?: string;
  proxyIp?: string;
  deviceProfile?: IDeviceProfile;
  createSessionOptions: ISessionCreateOptions;
  sessionTokenHash?: string;
}
