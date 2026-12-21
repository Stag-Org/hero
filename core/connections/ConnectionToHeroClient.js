"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const IPendingWaitEvent_1 = require("@stag-org/commons/interfaces/IPendingWaitEvent");
const TimeoutError_1 = require("@stag-org/commons/interfaces/TimeoutError");
const eventUtils_1 = require("@stag-org/commons/lib/eventUtils");
const Logger_1 = require("@stag-org/commons/lib/Logger");
const Resolvable_1 = require("@stag-org/commons/lib/Resolvable");
const VersionUtils_1 = require("@stag-org/commons/lib/VersionUtils");
const EmittingTransportToClient_1 = require("@stag-org/net/lib/EmittingTransportToClient");
const BrowserLaunchError_1 = require("@stag-org/unblocked-agent/errors/BrowserLaunchError");
const index_1 = require("../index");
const CommandRunner_1 = require("../lib/CommandRunner");
const FrameEnvironment_1 = require("../lib/FrameEnvironment");
const RemoteEvents_1 = require("../lib/RemoteEvents");
const Session_1 = require("../lib/Session");
const Tab_1 = require("../lib/Tab");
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
        this.sessionIdToRemoteEvents = new Map();
        // sessions this connection created or was given (with their sessionToken). Kept after they close.
        this.accessibleSessionIds = new Set();
        this.activeCommandMessageIds = new Set();
        this.isTrusted = options.trusted === true;
        transport.on('message', message => this.handleRequest(message));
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
        try {
            this.activeCommandMessageIds.add(messageId);
            if (recordCommands)
                await this.recordCommands(meta, payload.sendTime, recordCommands);
            data = await this.executeCommand(command, args, meta, nextCommandMeta);
            // make sure to get tab metadata
            data = this.serializeToMetadata(data);
        }
        catch (thrown) {
            const error = thrown;
            const isClosing = session?.isClosing || !!this.disconnectPromise;
            // if we're closing, don't emit errors
            let shouldSkipLogging = isClosing && error instanceof IPendingWaitEvent_1.CanceledPromiseError;
            // don't log timeouts when explicitly provided timeout (NOTE: doesn't cover goto)
            if (args && error instanceof TimeoutError_1.default) {
                for (const arg of args) {
                    if (arg && !Number.isNaN(arg.timeoutMs)) {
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
        if (options.maxConcurrentClientCount &&
            options.maxConcurrentClientCount < core.pool.maxConcurrentAgents) {
            core.pool.maxConcurrentAgents = options.maxConcurrentClientCount;
        }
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
            const closeAll = [];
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
        return this.sessionIdToRemoteEvents.size > 0 || this.activeCommandMessageIds.size > 0;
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
        const readableSessionIds = [];
        const sessionsToOpen = [
            [options.resumeSessionId, options.resumeSessionToken, 'resumeSessionToken'],
            [options.replaySessionId, options.replaySessionToken, 'replaySessionToken'],
        ];
        for (const [otherSessionId, token, tokenOption] of sessionsToOpen) {
            if (!otherSessionId)
                continue;
            await this.assertCanOpenSession(otherSessionId, token, tokenOption, options);
            readableSessionIds.push(otherSessionId);
        }
        const { session, tab, isSessionResume } = await Session_1.default.create(options, this.requireCore(), this.isTrusted);
        if (this.disconnectPromise) {
            // the client disconnected while the session was created: nobody is left to close a new one
            if (!isSessionResume)
                await session.close(true).catch(() => null);
            throw new IPendingWaitEvent_1.CanceledPromiseError('Connection closed');
        }
        for (const id of readableSessionIds)
            session.readableSessionIds.add(id);
        const sessionId = session.id;
        this.accessibleSessionIds.add(sessionId);
        if (!this.sessionIdToRemoteEvents.has(sessionId)) {
            const remoteEvents = new RemoteEvents_1.default(session, this.sendEvent);
            this.sessionIdToRemoteEvents.set(sessionId, remoteEvents);
            session.once('closing', () => this.sessionIdToRemoteEvents.delete(sessionId));
            session.once('closed', this.checkForAutoShutdown);
        }
        return {
            tabId: tab?.id,
            sessionId: session.id,
            frameId: tab?.mainFrameId,
            sessionToken: session.sessionToken,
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
    canAccessSession(sessionId) {
        return index_1.default.allowSessionAccessFromAnyConnection || this.accessibleSessionIds.has(sessionId);
    }
    assertCanReadSession(session, fromSessionId) {
        if (!fromSessionId || fromSessionId === session?.id)
            return;
        if (this.canAccessSession(fromSessionId))
            return;
        if (session?.readableSessionIds.has(fromSessionId))
            return;
        throw new Error(`This connection cannot read session "${fromSessionId}". Create a session with replaySessionId and replaySessionToken (the sessionToken of that session) to read its data.`);
    }
    async assertCanOpenSession(sessionId, sessionToken, tokenOption, options) {
        if (this.canAccessSession(sessionId))
            return;
        const isMatch = await Session_1.default.isSessionToken(sessionId, sessionToken, this.requireCore(), options.sessionDbDirectory);
        if (isMatch)
            return;
        throw new Error(`Session "${sessionId}" was created by another connection. Pass its sessionToken as ${tokenOption}. The script that created it can read it with "await hero.sessionToken".`);
    }
    async executeCommand(command, args, meta, commandMeta) {
        if (meta?.sessionId && !this.canAccessSession(meta.sessionId)) {
            throw new Error(`This connection did not create session "${meta.sessionId}", so it cannot send it commands. To continue a session from a new connection, create a session with its resumeSessionId and resumeSessionToken.`);
        }
        const session = Session_1.default.get(meta?.sessionId);
        if (readsFromSessionCommands.has(command)) {
            this.assertCanReadSession(session, args[0]);
        }
        const tab = meta ? Session_1.default.getTab(meta) : undefined;
        const frame = tab?.getFrameEnvironment(meta?.frameId);
        const events = meta ? this.sessionIdToRemoteEvents.get(meta.sessionId) : undefined;
        const commandRunner = new CommandRunner_1.default(command, args, {
            Session: session,
            Events: meta ? events?.getEventTarget(meta) : undefined,
            Core: this,
            Tab: tab,
            FrameEnvironment: frame,
        });
        if (session && commandMeta) {
            session.commands.presetMeta = commandMeta;
        }
        return await commandRunner.runFn();
    }
    disconnectIfInactive() {
        if (this.isActive() || this.autoShutdownMillis <= 0)
            return Promise.resolve();
        return this.disconnect();
    }
    checkForAutoShutdown() {
        if (this.autoShutdownMillis <= 0)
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