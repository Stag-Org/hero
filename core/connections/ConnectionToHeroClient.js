"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const IPendingWaitEvent_1 = require("@stag-org/commons/interfaces/IPendingWaitEvent");
const TimeoutError_1 = __importDefault(require("@stag-org/commons/interfaces/TimeoutError"));
const eventUtils_1 = require("@stag-org/commons/lib/eventUtils");
const Logger_1 = __importDefault(require("@stag-org/commons/lib/Logger"));
const Resolvable_1 = __importDefault(require("@stag-org/commons/lib/Resolvable"));
const VersionUtils_1 = require("@stag-org/commons/lib/VersionUtils");
const EmittingTransportToClient_1 = __importDefault(require("@stag-org/net/lib/EmittingTransportToClient"));
const BrowserLaunchError_1 = __importDefault(require("@stag-org/unblocked-agent/errors/BrowserLaunchError"));
const Path = __importStar(require("path"));
const index_1 = __importDefault(require("../index"));
const CommandRunner_1 = __importDefault(require("../lib/CommandRunner"));
const FrameEnvironment_1 = __importDefault(require("../lib/FrameEnvironment"));
const RemoteEvents_1 = __importDefault(require("../lib/RemoteEvents"));
const Session_1 = __importDefault(require("../lib/Session"));
const SessionTokens_1 = require("../lib/SessionTokens");
const Tab_1 = __importDefault(require("../lib/Tab"));
const { version } = require('../package.json');
const { log } = (0, Logger_1.default)(module);
// commands whose first argument names the session to read data from
const readsFromSessionCommands = new Set([
    'Session.getCollectedAssetNames',
    'Session.getSnippets',
    'Session.getDetachedResources',
    'Session.getDetachedElements',
]);
class ConnectionToHeroClient extends eventUtils_1.TypedEventEmitter {
    get autoShutdownMillis() {
        return this.core?.clearIdleConnectionsAfterMillis ?? 0;
    }
    constructor(transport, 
    // released when the connection disconnects
    core, options = {}) {
        super();
        this.transport = transport;
        this.core = core;
        this.disconnectPromise = null;
        this.pendingFinalizations = new Set();
        this.pendingCreations = new Set();
        this.sessionIdToRemoteEvents = new Map();
        // the sessionTokenHash of each session this connection created or was given (with its sessionToken). Kept after the
        // sessions close. A session id is not enough: a database in another directory, or a later one, can have the same id.
        this.sessionTokenHashes = new Set();
        // the database path of each sessionId this connection chose for a session that failed to start. A session that fails
        // before it is recorded can leave a database with no session record, and only this connection may use that id again.
        this.failedSessionDbPaths = new Set();
        this.activeCommandMessageIds = new Set();
        this.isTrusted = options.trusted === true;
        // a message that isn't a command fails only itself
        transport.on('message', message => this.handleRequest(message).catch(error => log.error('ConnectionToClient.HandleRequestError', { error, sessionId: null })));
        transport.once('disconnected', error => this.disconnect(error ?? undefined));
        this.sendEvent = this.sendEvent.bind(this);
        this.checkForAutoShutdown = this.checkForAutoShutdown.bind(this);
        this.disconnectIfInactive = this.disconnectIfInactive.bind(this);
    }
    ///////  CORE CONNECTION  /////////////////////////////////////////////////////////////////////////////////////
    async handleRequest(payload) {
        const { messageId, command, meta, recordCommands, ...nextCommandMeta } = payload;
        const session = meta?.sessionId ? Session_1.default.get(meta.sessionId) : undefined;
        // json converts args to null which breaks undefined argument handlers
        const args = payload.args.map(x => (x === null ? undefined : x));
        let data;
        let errorAsData = false;
        try {
            this.activeCommandMessageIds.add(messageId);
            if (recordCommands)
                await this.recordCommands(meta, payload.sendTime, recordCommands);
            data = await this.executeCommand(command, args, meta, nextCommandMeta);
            // make sure to get tab metadata
            data = this.serializeToMetadata(data);
            errorAsData = data instanceof Error;
        }
        catch (thrown) {
            const error = (thrown ?? new Error('Command rejected without an error'));
            const isClosing = session?.isClosing || !!this.disconnectPromise;
            // if we're closing, don't emit errors
            let shouldSkipLogging = isClosing && error instanceof IPendingWaitEvent_1.CanceledPromiseError;
            // don't log timeouts when explicitly provided timeout (NOTE: doesn't cover goto)
            if (args && error instanceof TimeoutError_1.default) {
                for (const arg of args) {
                    if (arg && Number.isFinite(arg.timeoutMs)) {
                        shouldSkipLogging = true;
                    }
                }
            }
            const isLaunchError = this.isLaunchError(error);
            const isDirect = this.transport instanceof EmittingTransportToClient_1.default;
            if ((isDirect === false && shouldSkipLogging === false) || isLaunchError) {
                log.error('ConnectionToClient.HandleRequestError', {
                    error,
                    sessionId: meta?.sessionId,
                });
            }
            data = this.serializeError(error);
            data.isDisconnecting = isClosing;
        }
        finally {
            this.activeCommandMessageIds.delete(messageId);
        }
        const response = {
            responseId: messageId,
            ...(errorAsData ? { errorAsData: true } : {}),
            data,
        };
        try {
            await this.transport.send(response);
        }
        catch (err) {
            // the client disconnected before the response could be sent
            if (err instanceof IPendingWaitEvent_1.CanceledPromiseError || /websocket (was|is) not open/i.test(String(err))) {
                return;
            }
            throw err;
        }
    }
    async connect(options = {}) {
        const core = this.requireCore();
        if (options.version) {
            if (!(0, VersionUtils_1.isSemverSatisfied)(options.version, version)) {
                throw new Error(`This Hero Core (version=${version}) cannot satisfy the requested version (${options.version}).`);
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
    logUnhandledError(error, fatalError = false) {
        if (fatalError) {
            log.error('ConnectionToClient.UnhandledError(fatal)', {
                clientError: error,
                sessionId: null,
            });
        }
        else {
            log.error('ConnectionToClient.UnhandledErrorOrRejection', {
                clientError: error,
                sessionId: null,
            });
        }
    }
    async disconnect(fatalError) {
        if (this.disconnectPromise)
            return this.disconnectPromise;
        const resolvable = new Resolvable_1.default();
        this.disconnectPromise = resolvable.promise;
        try {
            const logId = log.stats('ConnectionToClient.Disconnecting', { sessionId: null, fatalError });
            clearTimeout(this.autoShutdownTimer);
            for (const pending of this.pendingCreations)
                pending.abort(new IPendingWaitEvent_1.CanceledPromiseError('Connection closed'));
            const closeAll = [...this.pendingFinalizations];
            for (const id of this.sessionIdToRemoteEvents.keys()) {
                const session = Session_1.default.get(id);
                if (session)
                    closeAll.push(session.close(true).catch(err => err));
            }
            await Promise.all([...closeAll, this.transport.disconnect?.(fatalError)]);
            this.emit('disconnected', fatalError);
            log.stats('ConnectionToClient.Disconnected', { sessionId: null, parentLogId: logId });
        }
        finally {
            resolvable.resolve();
            this.core = null;
        }
    }
    isActive() {
        return (this.pendingCreations.size > 0 ||
            this.sessionIdToRemoteEvents.size > 0 ||
            this.activeCommandMessageIds.size > 0);
    }
    isAllowedCommand(method) {
        return (method === 'connect' ||
            method === 'disconnect' ||
            method === 'logUnhandledError' ||
            method === 'createSession');
    }
    sendEvent(message) {
        void this.transport
            .send(message)
            .catch(error => log.error('ERROR sending message', { error, message, sessionId: null }));
    }
    ///////  SESSION /////////////////////////////////////////////////////////////////////////////////////////////////////
    async createSession(options = {}) {
        if (this.disconnectPromise)
            throw new Error('Connection closed');
        clearTimeout(this.autoShutdownTimer);
        const pending = new AbortController();
        this.pendingCreations.add(pending);
        try {
            return await this.startSession(options, pending.signal);
        }
        finally {
            this.pendingCreations.delete(pending);
            if (!this.disconnectPromise &&
                !this.sessionIdToRemoteEvents.size &&
                !this.pendingCreations.size)
                this.checkForAutoShutdown();
        }
    }
    async startSession(options, signal) {
        const core = this.requireCore();
        // a sessionId the client chooses can name a stored session. Using it again opens that database, so it needs that
        // session's token, unless the client is the program that runs Core (a trusted connection).
        const { sessionId: chosenId, sessionToken, sessionDbDirectory } = options;
        let chosenDbPath;
        if (chosenId && !this.isTrusted) {
            chosenDbPath = Session_1.default.getDbPath(chosenId, core, sessionDbDirectory);
            await this.assertCanOpenSession(chosenId, chosenDbPath, sessionToken, 'sessionToken', true, this.failedSessionDbPaths.has(chosenDbPath));
        }
        const readableSessionIds = new Map();
        const sessionsToOpen = [
            [options.resumeSessionId, options.resumeSessionToken, 'resumeSessionToken'],
            [options.replaySessionId, options.replaySessionToken, 'replaySessionToken'],
        ];
        for (const [otherSessionId, token, tokenOption] of sessionsToOpen) {
            if (!otherSessionId)
                continue;
            // the new session reads the database in its sessionDbDirectory. A resume continues the open session with this
            // id instead, if there is one: check that too, as it can be stored elsewhere (and close before it is resumed).
            const dbPath = Session_1.default.getDbPath(otherSessionId, core, sessionDbDirectory);
            const openSession = otherSessionId === options.resumeSessionId &&
                options.resumeSessionStartLocation !== 'sessionStart'
                ? Session_1.default.get(otherSessionId)
                : undefined;
            const isOpenElsewhere = !!openSession && openSession.db.path !== dbPath;
            if (isOpenElsewhere) {
                await this.assertCanOpenSession(otherSessionId, openSession.db.path, token, tokenOption);
            }
            const sessionTokenHash = await this.assertCanOpenSession(otherSessionId, dbPath, token, tokenOption, isOpenElsewhere);
            readableSessionIds.set(otherSessionId, sessionTokenHash);
        }
        // a session that fails to start after it is built keeps its database under its token: make the token here, so
        // this connection knows its hash and can use the id again
        const newSessionToken = (0, SessionTokens_1.createSessionToken)();
        this.sessionTokenHashes.add((0, SessionTokens_1.hashSessionToken)(newSessionToken));
        let created;
        try {
            created = await Session_1.default.create(options, core, this.isTrusted, newSessionToken, signal);
        }
        catch (error) {
            if (chosenDbPath)
                this.failedSessionDbPaths.add(chosenDbPath);
            throw error;
        }
        const { session, tab, isSessionResume } = created;
        if (this.disconnectPromise) {
            // the client disconnected while the session was created: nobody is left to close a new one
            if (!isSessionResume)
                await session.close(true).catch(() => null);
            throw new IPendingWaitEvent_1.CanceledPromiseError('Connection closed');
        }
        for (const [id, hash] of readableSessionIds)
            session.readableSessionIds.set(id, hash);
        const sessionId = session.id;
        this.sessionTokenHashes.add(session.sessionTokenHash);
        if (!this.sessionIdToRemoteEvents.has(sessionId)) {
            const remoteEvents = new RemoteEvents_1.default(session, this.sendEvent);
            this.sessionIdToRemoteEvents.set(sessionId, remoteEvents);
            session.once('closing', () => {
                this.sessionIdToRemoteEvents.delete(sessionId);
                const pending = session.close(true).then(() => undefined, () => undefined);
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
    async recordCommands(meta, sendTime, recordCommands) {
        if (!recordCommands.length)
            return;
        const promises = [];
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
    canAccessSession(sessionTokenHash) {
        return (index_1.default.allowSessionAccessFromAnyConnection ||
            (!!sessionTokenHash && this.sessionTokenHashes.has(sessionTokenHash)));
    }
    async assertCanReadSession(session, fromSessionId) {
        if (!fromSessionId || fromSessionId === session?.id)
            return;
        let sessionTokenHash;
        if (session) {
            // the database the session reads for that id
            const core = this.requireCore();
            const dbPath = Path.resolve(session.getCustomSessionPath(fromSessionId) ?? Session_1.default.getDbPath(fromSessionId, core));
            sessionTokenHash = (await Session_1.default.findSessionTokenHash(fromSessionId, dbPath, core))
                ?.sessionTokenHash;
        }
        if (this.canAccessSession(sessionTokenHash))
            return;
        // a session created with this session's token, and the database still holds it
        if (sessionTokenHash && session?.readableSessionIds.get(fromSessionId) === sessionTokenHash) {
            return;
        }
        throw new Error(`This connection cannot read session "${fromSessionId}". Create a session with replaySessionId and replaySessionToken (the sessionToken of that session) to read its data.`);
    }
    /**
     * Checks that this connection created the session whose database is at dbPath, or presents its sessionToken, and
     * returns its sessionTokenHash. With `ifStored`, a dbPath that holds no database passes.
     * With `ifUnrecorded`, so does a database with no session record (one left by this connection's failed session).
     */
    async assertCanOpenSession(sessionId, dbPath, sessionToken, tokenOption, ifStored = false, ifUnrecorded = false) {
        if (index_1.default.allowSessionAccessFromAnyConnection)
            return undefined;
        const found = await Session_1.default.findSessionTokenHash(sessionId, dbPath, this.requireCore());
        if (!found && ifStored)
            return undefined;
        if (found && !found.isRecorded && ifUnrecorded)
            return undefined;
        const sessionTokenHash = found?.sessionTokenHash;
        if (this.canAccessSession(sessionTokenHash))
            return sessionTokenHash;
        if ((0, SessionTokens_1.isSessionTokenMatch)(sessionToken, sessionTokenHash))
            return sessionTokenHash;
        throw new Error(`Session "${sessionId}" was not found, or was created by another connection. Pass its sessionToken as ${tokenOption}. The script that created it can read it with "await hero.sessionToken".`);
    }
    async executeCommand(command, args, meta, commandMeta) {
        const session = Session_1.default.get(meta?.sessionId);
        if (session && !this.canAccessSession(session.sessionTokenHash)) {
            throw new Error(`This connection did not create session "${session.id}", so it cannot send it commands. To continue a session from a new connection, create a session with its resumeSessionId and resumeSessionToken.`);
        }
        if (readsFromSessionCommands.has(command)) {
            await this.assertCanReadSession(session, args[0]);
        }
        const tab = meta ? Session_1.default.getTab(meta) : undefined;
        const frame = tab?.getFrameEnvironment(meta?.frameId);
        const events = meta ? this.sessionIdToRemoteEvents.get(meta.sessionId) : undefined;
        const commandRunner = new CommandRunner_1.default(command, args, {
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
        }
        finally {
            if (session && commandMeta && session.commands.presetMeta === commandMeta)
                session.commands.presetMeta = null;
        }
    }
    disconnectIfInactive() {
        if (this.isActive() || this.autoShutdownMillis <= 0)
            return Promise.resolve();
        return this.disconnect();
    }
    checkForAutoShutdown() {
        if (this.disconnectPromise || this.autoShutdownMillis <= 0)
            return;
        clearTimeout(this.autoShutdownTimer);
        this.autoShutdownTimer = setTimeout(this.disconnectIfInactive, this.autoShutdownMillis).unref();
    }
    isLaunchError(error) {
        return (error instanceof BrowserLaunchError_1.default ||
            error.name === 'BrowserLaunchError' ||
            error.name === 'DependenciesMissingError');
    }
    requireCore() {
        if (!this.core)
            throw new Error('Connection closed');
        return this.core;
    }
    serializeToMetadata(data) {
        if (!data || typeof data !== 'object')
            return data;
        if (data instanceof Tab_1.default || data instanceof FrameEnvironment_1.default) {
            return data.toJSON();
        }
        if (Array.isArray(data)) {
            return data.map(x => this.serializeToMetadata(x));
        }
        for (const [key, value] of Object.entries(data)) {
            if (value instanceof Tab_1.default || value instanceof FrameEnvironment_1.default)
                data[key] = value.toJSON();
        }
        return data;
    }
    serializeError(error) {
        if (this.isLaunchError(error)) {
            const message = `Hero Core failed to launch Chrome - ${error.message}. See Hero Core's console logs for details.`;
            error.stack = error.stack?.replace(error.message, message);
            error.message = message;
        }
        if (error instanceof Error)
            return error;
        return new Error(`Unknown error occurred ${error}`);
    }
}
exports.default = ConnectionToHeroClient;
//# sourceMappingURL=ConnectionToHeroClient.js.map