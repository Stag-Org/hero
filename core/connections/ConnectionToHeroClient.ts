import { CanceledPromiseError } from '@stag-org/commons/interfaces/IPendingWaitEvent';
import TimeoutError from '@stag-org/commons/interfaces/TimeoutError';
import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';
import Log from '@stag-org/commons/lib/Logger';
import Resolvable from '@stag-org/commons/lib/Resolvable';
import { isSemverSatisfied } from '@stag-org/commons/lib/VersionUtils';
import ICoreCommandRequestPayload from '@stag-org/hero-interfaces/ICoreCommandRequestPayload';
import ICoreListenerPayload from '@stag-org/hero-interfaces/ICoreListenerPayload';
import ISessionCreateOptions from '@stag-org/hero-interfaces/ISessionCreateOptions';
import ISessionMeta from '@stag-org/hero-interfaces/ISessionMeta';
import IConnectionToClient, {
  IConnectionToClientEvents,
} from '@stag-org/net/interfaces/IConnectionToClient';
import ICoreResponsePayload from '@stag-org/net/interfaces/ICoreResponsePayload';
import ITransport from '@stag-org/net/interfaces/ITransport';
import EmittingTransportToClient from '@stag-org/net/lib/EmittingTransportToClient';
import BrowserLaunchError from '@stag-org/unblocked-agent/errors/BrowserLaunchError';
import * as Path from 'path';
import HeroCore from '../index';
import CommandRunner, { ICommandableTarget } from '../lib/CommandRunner';
import { ICommandPresetMeta } from '../lib/Commands';
import FrameEnvironment from '../lib/FrameEnvironment';
import RemoteEvents from '../lib/RemoteEvents';
import Session from '../lib/Session';
import { createSessionToken, hashSessionToken, isSessionTokenMatch } from '../lib/SessionTokens';
import Tab from '../lib/Tab';

const { version } = require('../package.json');

const { log } = Log(module);

// commands whose first argument names the session to read data from
const readsFromSessionCommands = new Set([
  'Session.getCollectedAssetNames',
  'Session.getSnippets',
  'Session.getDetachedResources',
  'Session.getDetachedElements',
]);

export interface IConnectionToHeroClientOptions {
  /**
   * The client is the program that runs Core, in the same process. Leave it unset (untrusted) for a connection that
   * carries another program's messages, whatever its transport or address: a bridge can relay network traffic, and a
   * reverse proxy makes remote clients look local.
   */
  trusted?: boolean;
}

export default class ConnectionToHeroClient
  extends TypedEventEmitter<IConnectionToClientEvents>
  implements IConnectionToClient<any, {}>, ICommandableTarget
{
  public disconnectPromise: Promise<void> | null = null;
  /**
   * The program that runs Core made this connection to itself (for example through a TransportBridge), so the
   * client and Core are one program. Only the code that adds the connection sets it: see HeroCore.addConnection.
   */
  public readonly isTrusted: boolean;

  private get autoShutdownMillis(): number {
    return this.core?.clearIdleConnectionsAfterMillis ?? 0;
  }

  private readonly pendingFinalizations = new Set<Promise<void>>();
  private readonly pendingCreations = new Set<AbortController>();
  private autoShutdownTimer?: NodeJS.Timeout;
  private readonly sessionIdToRemoteEvents = new Map<string, RemoteEvents>();
  // the sessionTokenHash of each session this connection created or was given (with its sessionToken). Kept after the
  // sessions close. A session id is not enough: a database in another directory, or a later one, can have the same id.
  private readonly sessionTokenHashes = new Set<string>();
  // the database path of each sessionId this connection chose for a session that failed to start. A session that fails
  // before it is recorded can leave a database with no session record, and only this connection may use that id again.
  private readonly failedSessionDbPaths = new Set<string>();
  private activeCommandMessageIds = new Set<string>();

  constructor(
    readonly transport: ITransport,
    // released when the connection disconnects
    private core: HeroCore | null,
    options: IConnectionToHeroClientOptions = {},
  ) {
    super();
    this.isTrusted = options.trusted === true;
    // a message that isn't a command fails only itself
    transport.on('message', message =>
      this.handleRequest(message).catch(error =>
        log.error('ConnectionToClient.HandleRequestError', { error, sessionId: null }),
      ),
    );
    transport.once('disconnected', error => this.disconnect(error ?? undefined));
    this.sendEvent = this.sendEvent.bind(this);
    this.checkForAutoShutdown = this.checkForAutoShutdown.bind(this);
    this.disconnectIfInactive = this.disconnectIfInactive.bind(this);
  }

  ///////  CORE CONNECTION  /////////////////////////////////////////////////////////////////////////////////////

  public async handleRequest(payload: ICoreCommandRequestPayload): Promise<void> {
    const { messageId, command, meta, recordCommands, ...nextCommandMeta } = payload;
    const session = meta?.sessionId ? Session.get(meta.sessionId) : undefined;

    // json converts args to null which breaks undefined argument handlers
    const args = payload.args.map(x => (x === null ? undefined : x));

    let data: any;
    let errorAsData = false;
    try {
      this.activeCommandMessageIds.add(messageId);
      if (recordCommands) await this.recordCommands(meta, payload.sendTime, recordCommands);
      data = await this.executeCommand(command, args, meta, nextCommandMeta);

      // make sure to get tab metadata
      data = this.serializeToMetadata(data);
      errorAsData = data instanceof Error;
    } catch (thrown) {
      const error = (thrown ?? new Error('Command rejected without an error')) as Error;
      const isClosing = session?.isClosing || !!this.disconnectPromise;
      // if we're closing, don't emit errors
      let shouldSkipLogging = isClosing && error instanceof CanceledPromiseError;

      // don't log timeouts when explicitly provided timeout (NOTE: doesn't cover goto)
      if (args && error instanceof TimeoutError) {
        for (const arg of args) {
          if (arg && Number.isFinite((arg as { timeoutMs?: number }).timeoutMs)) {
            shouldSkipLogging = true;
          }
        }
      }

      const isLaunchError = this.isLaunchError(error);
      const isDirect = this.transport instanceof EmittingTransportToClient;

      if ((isDirect === false && shouldSkipLogging === false) || isLaunchError) {
        log.error('ConnectionToClient.HandleRequestError', {
          error,
          sessionId: meta?.sessionId,
        });
      }
      data = this.serializeError(error);
      data.isDisconnecting = isClosing;
    } finally {
      this.activeCommandMessageIds.delete(messageId);
    }

    const response: ICoreResponsePayload<any, any> = {
      responseId: messageId,
      ...(errorAsData ? { errorAsData: true as const } : {}),
      data,
    };
    try {
      await this.transport.send(response);
    } catch (err) {
      // the client disconnected before the response could be sent
      if (err instanceof CanceledPromiseError || /websocket (was|is) not open/i.test(String(err))) {
        return;
      }
      throw err;
    }
  }

  public async connect(
    options: { maxConcurrentClientCount?: number; version?: string } = {},
  ): Promise<{ maxConcurrency: number }> {
    const core = this.requireCore();
    if (options.version) {
      if (!isSemverSatisfied(options.version, version)) {
        throw new Error(
          `This Hero Core (version=${version}) cannot satisfy the requested version (${options.version}).`,
        );
      }
    }
    // the pool is shared by every connection, so a client's maxConcurrentClientCount does not change it. A client
    // limits its own sessions (ConnectionToHeroCore queues them).
    this.disconnectPromise = null;
    await core.start();
    return {
      maxConcurrency: core.pool.maxConcurrentAgents,
    };
  }

  public logUnhandledError(error: Error, fatalError = false): void {
    if (fatalError) {
      log.error('ConnectionToClient.UnhandledError(fatal)', {
        clientError: error,
        sessionId: null,
      });
    } else {
      log.error('ConnectionToClient.UnhandledErrorOrRejection', {
        clientError: error,
        sessionId: null,
      });
    }
  }

  public async disconnect(fatalError?: Error): Promise<void> {
    if (this.disconnectPromise) return this.disconnectPromise;
    const resolvable = new Resolvable<void>();
    this.disconnectPromise = resolvable.promise;
    try {
      const logId = log.stats('ConnectionToClient.Disconnecting', { sessionId: null, fatalError });
      clearTimeout(this.autoShutdownTimer);
      for (const pending of this.pendingCreations)
        pending.abort(new CanceledPromiseError('Connection closed'));
      const closeAll: Promise<any>[] = [...this.pendingFinalizations];
      for (const id of this.sessionIdToRemoteEvents.keys()) {
        const session = Session.get(id);
        if (session) closeAll.push(session.close(true).catch(err => err));
      }

      await Promise.all([...closeAll, this.transport.disconnect?.(fatalError)]);
      this.emit('disconnected', fatalError);
      log.stats('ConnectionToClient.Disconnected', { sessionId: null, parentLogId: logId });
    } finally {
      resolvable.resolve();
      this.core = null;
    }
  }

  public isActive(): boolean {
    return (
      this.pendingCreations.size > 0 ||
      this.sessionIdToRemoteEvents.size > 0 ||
      this.activeCommandMessageIds.size > 0
    );
  }

  public isAllowedCommand(method: string): boolean {
    return (
      method === 'connect' ||
      method === 'disconnect' ||
      method === 'logUnhandledError' ||
      method === 'createSession'
    );
  }

  public sendEvent(message: ICoreListenerPayload): void {
    void this.transport
      .send(message)
      .catch(error => log.error('ERROR sending message', { error, message, sessionId: null }));
  }

  ///////  SESSION /////////////////////////////////////////////////////////////////////////////////////////////////////

  public async createSession(
    options: ISessionCreateOptions = {},
  ): Promise<ISessionMeta & { sessionToken: string; lastCommandId?: number }> {
    if (this.disconnectPromise) throw new Error('Connection closed');
    clearTimeout(this.autoShutdownTimer);
    const pending = new AbortController();
    this.pendingCreations.add(pending);
    try {
      return await this.startSession(options, pending.signal);
    } finally {
      this.pendingCreations.delete(pending);
      if (
        !this.disconnectPromise &&
        !this.sessionIdToRemoteEvents.size &&
        !this.pendingCreations.size
      )
        this.checkForAutoShutdown();
    }
  }

  private async startSession(
    options: ISessionCreateOptions,
    signal: AbortSignal,
  ): Promise<ISessionMeta & { sessionToken: string; lastCommandId?: number }> {
    const core = this.requireCore();

    // a sessionId the client chooses can name a stored session. Using it again opens that database, so it needs that
    // session's token, unless the client is the program that runs Core (a trusted connection).
    const { sessionId: chosenId, sessionToken, sessionDbDirectory } = options;
    let chosenDbPath: string | undefined;
    if (chosenId && !this.isTrusted) {
      chosenDbPath = Session.getDbPath(chosenId, core, sessionDbDirectory);
      await this.assertCanOpenSession(
        chosenId,
        chosenDbPath,
        sessionToken,
        'sessionToken',
        true,
        this.failedSessionDbPaths.has(chosenDbPath),
      );
    }

    const readableSessionIds = new Map<string, string | undefined>();
    const sessionsToOpen: [string | undefined, string | undefined, string][] = [
      [options.resumeSessionId, options.resumeSessionToken, 'resumeSessionToken'],
      [options.replaySessionId, options.replaySessionToken, 'replaySessionToken'],
    ];
    for (const [otherSessionId, token, tokenOption] of sessionsToOpen) {
      if (!otherSessionId) continue;
      // the new session reads the database in its sessionDbDirectory. A resume continues the open session with this
      // id instead, if there is one: check that too, as it can be stored elsewhere (and close before it is resumed).
      const dbPath = Session.getDbPath(otherSessionId, core, sessionDbDirectory);
      const openSession =
        otherSessionId === options.resumeSessionId &&
        options.resumeSessionStartLocation !== 'sessionStart'
          ? Session.get(otherSessionId)
          : undefined;
      const isOpenElsewhere = !!openSession && openSession.db.path !== dbPath;
      if (isOpenElsewhere) {
        await this.assertCanOpenSession(otherSessionId, openSession.db.path, token, tokenOption);
      }
      const sessionTokenHash = await this.assertCanOpenSession(
        otherSessionId,
        dbPath,
        token,
        tokenOption,
        isOpenElsewhere,
      );
      readableSessionIds.set(otherSessionId, sessionTokenHash);
    }

    // a session that fails to start after it is built keeps its database under its token: make the token here, so
    // this connection knows its hash and can use the id again
    const newSessionToken = createSessionToken();
    this.sessionTokenHashes.add(hashSessionToken(newSessionToken));
    let created: Awaited<ReturnType<typeof Session.create>>;
    try {
      created = await Session.create(options, core, this.isTrusted, newSessionToken, signal);
    } catch (error) {
      if (chosenDbPath) this.failedSessionDbPaths.add(chosenDbPath);
      throw error;
    }
    const { session, tab, isSessionResume } = created;
    if (this.disconnectPromise) {
      // the client disconnected while the session was created: nobody is left to close a new one
      if (!isSessionResume) await session.close(true).catch(() => null);
      throw new CanceledPromiseError('Connection closed');
    }
    for (const [id, hash] of readableSessionIds) session.readableSessionIds.set(id, hash);
    const sessionId = session.id;
    this.sessionTokenHashes.add(session.sessionTokenHash);
    if (!this.sessionIdToRemoteEvents.has(sessionId)) {
      const remoteEvents = new RemoteEvents(session, this.sendEvent);
      this.sessionIdToRemoteEvents.set(sessionId, remoteEvents);
      session.once('closing', () => {
        this.sessionIdToRemoteEvents.delete(sessionId);
        const pending = session.close(true).then(
          () => undefined,
          () => undefined,
        );
        this.pendingFinalizations.add(pending);
        void pending.then(() => this.pendingFinalizations.delete(pending));
      });
      session.once('closed', this.checkForAutoShutdown);
    }
    return {
      tabId: tab?.id,
      sessionId: session.id,
      frameId: tab?.mainFrameId,
      sessionToken: session.sessionToken,
      ...(session.commands.lastId ? { lastCommandId: session.commands.lastId } : {}),
    };
  }

  /////// INTERNAL FUNCTIONS /////////////////////////////////////////////////////////////////////////////

  private async recordCommands(
    meta: ISessionMeta | undefined,
    sendTime: number,
    recordCommands: NonNullable<ICoreCommandRequestPayload['recordCommands']>,
  ): Promise<void> {
    if (!recordCommands.length) return;

    const promises: Promise<any>[] = [];
    for (const { command, args, commandId, startTime } of recordCommands) {
      const cleanArgs = args.map(x => (x === null ? undefined : x));
      const promise = this.executeCommand(command, cleanArgs, meta, {
        commandId,
        startTime,
        sendTime,
      }).catch(error => {
        log.warn('RecordingCommandsFailed', {
          sessionId: meta?.sessionId ?? null,
          error,
          command,
        });
      });
      promises.push(promise);
    }
    await Promise.all(promises);
  }

  private canAccessSession(sessionTokenHash: string | undefined): boolean {
    return (
      HeroCore.allowSessionAccessFromAnyConnection ||
      (!!sessionTokenHash && this.sessionTokenHashes.has(sessionTokenHash))
    );
  }

  private async assertCanReadSession(
    session: Session | undefined,
    fromSessionId: string,
  ): Promise<void> {
    if (!fromSessionId || fromSessionId === session?.id) return;
    let sessionTokenHash: string | undefined;
    if (session) {
      // the database the session reads for that id
      const core = this.requireCore();
      const dbPath = Path.resolve(
        session.getCustomSessionPath(fromSessionId) ?? Session.getDbPath(fromSessionId, core),
      );
      sessionTokenHash = (await Session.findSessionTokenHash(fromSessionId, dbPath, core))
        ?.sessionTokenHash;
    }
    if (this.canAccessSession(sessionTokenHash)) return;
    // a session created with this session's token, and the database still holds it
    if (sessionTokenHash && session?.readableSessionIds.get(fromSessionId) === sessionTokenHash) {
      return;
    }
    throw new Error(
      `This connection cannot read session "${fromSessionId}". Create a session with replaySessionId and replaySessionToken (the sessionToken of that session) to read its data.`,
    );
  }

  /**
   * Checks that this connection created the session whose database is at dbPath, or presents its sessionToken, and
   * returns its sessionTokenHash. With `ifStored`, a dbPath that holds no database passes.
   * With `ifUnrecorded`, so does a database with no session record (one left by this connection's failed session).
   */
  private async assertCanOpenSession(
    sessionId: string,
    dbPath: string,
    sessionToken: string | undefined,
    tokenOption: string,
    ifStored = false,
    ifUnrecorded = false,
  ): Promise<string | undefined> {
    if (HeroCore.allowSessionAccessFromAnyConnection) return undefined;
    const found = await Session.findSessionTokenHash(sessionId, dbPath, this.requireCore());
    if (!found && ifStored) return undefined;
    if (found && !found.isRecorded && ifUnrecorded) return undefined;
    const sessionTokenHash = found?.sessionTokenHash;
    if (this.canAccessSession(sessionTokenHash)) return sessionTokenHash;
    if (isSessionTokenMatch(sessionToken, sessionTokenHash)) return sessionTokenHash;
    throw new Error(
      `Session "${sessionId}" was not found, or was created by another connection. Pass its sessionToken as ${tokenOption}. The script that created it can read it with "await hero.sessionToken".`,
    );
  }

  private async executeCommand(
    command: string,
    args: any[],
    meta: ISessionMeta | undefined,
    commandMeta: ICommandPresetMeta,
  ): Promise<any> {
    const session = Session.get(meta?.sessionId);
    if (session && !this.canAccessSession(session.sessionTokenHash)) {
      throw new Error(
        `This connection did not create session "${session.id}", so it cannot send it commands. To continue a session from a new connection, create a session with its resumeSessionId and resumeSessionToken.`,
      );
    }
    if (readsFromSessionCommands.has(command)) {
      await this.assertCanReadSession(session, args[0]);
    }
    const tab = meta ? Session.getTab(meta) : undefined;
    const frame = tab?.getFrameEnvironment(meta?.frameId);
    const events = meta ? this.sessionIdToRemoteEvents.get(meta.sessionId) : undefined;

    const commandRunner = new CommandRunner(command, args, {
      Session: session,
      Events: meta && command.startsWith('Events.') ? events?.getEventTarget(meta) : undefined,
      Core: this,
      Tab: tab,
      FrameEnvironment: frame,
    });

    if (session && commandMeta) {
      session.commands.presetMeta = commandMeta;
    }

    // Recorded commands consume the preset synchronously. Do not leave it for an unrelated call.
    try {
      return commandRunner.runFn();
    } finally {
      if (session && commandMeta && session.commands.presetMeta === commandMeta)
        session.commands.presetMeta = null;
    }
  }

  private disconnectIfInactive(): Promise<void> {
    if (this.isActive() || this.autoShutdownMillis <= 0) return Promise.resolve();
    return this.disconnect();
  }

  private checkForAutoShutdown(): void {
    if (this.disconnectPromise || this.autoShutdownMillis <= 0) return;
    clearTimeout(this.autoShutdownTimer);
    this.autoShutdownTimer = setTimeout(this.disconnectIfInactive, this.autoShutdownMillis).unref();
  }

  private isLaunchError(error: Error): boolean {
    return (
      error instanceof BrowserLaunchError ||
      error.name === 'BrowserLaunchError' ||
      error.name === 'DependenciesMissingError'
    );
  }

  private requireCore(): HeroCore {
    if (!this.core) throw new Error('Connection closed');
    return this.core;
  }

  private serializeToMetadata(data: any): any {
    if (!data || typeof data !== 'object') return data;
    if (data instanceof Tab || data instanceof FrameEnvironment) {
      return data.toJSON();
    }

    if (Array.isArray(data)) {
      return data.map(x => this.serializeToMetadata(x));
    }

    for (const [key, value] of Object.entries(data)) {
      if (value instanceof Tab || value instanceof FrameEnvironment) data[key] = value.toJSON();
    }

    return data;
  }

  private serializeError(error: Error): object {
    if (this.isLaunchError(error)) {
      const message = `Hero Core failed to launch Chrome - ${error.message}. See Hero Core's console logs for details.`;
      error.stack = error.stack?.replace(error.message, message);
      error.message = message;
    }
    if (error instanceof Error) return error;

    return new Error(`Unknown error occurred ${error}`);
  }
}
