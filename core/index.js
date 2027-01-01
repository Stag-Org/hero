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
exports.CoreServer = exports.LocationTrigger = exports.Session = exports.Tab = void 0;
const eventUtils_1 = require("@stag-org/commons/lib/eventUtils");
const Logger_1 = __importStar(require("@stag-org/commons/lib/Logger"));
const Resolvable_1 = __importDefault(require("@stag-org/commons/lib/Resolvable"));
const ShutdownHandler_1 = __importDefault(require("@stag-org/commons/lib/ShutdownHandler"));
const utils_1 = require("@stag-org/commons/lib/utils");
const default_browser_emulator_1 = __importDefault(require("@stag-org/default-browser-emulator"));
const default_human_emulator_1 = __importDefault(require("@stag-org/default-human-emulator"));
const ad_blocker_plugin_1 = __importDefault(require("@stag-org/ad-blocker-plugin"));
const IPluginTypes_1 = require("@stag-org/hero-interfaces/IPluginTypes");
const extractPlugins_1 = __importDefault(require("@stag-org/hero-plugin-utils/lib/utils/extractPlugins"));
const requirePlugins_1 = __importDefault(require("@stag-org/hero-plugin-utils/lib/utils/requirePlugins"));
const EmittingTransportToClient_1 = __importDefault(require("@stag-org/net/lib/EmittingTransportToClient"));
const Pool_1 = __importDefault(require("@stag-org/unblocked-agent/lib/Pool"));
const Location_1 = require("@stag-org/unblocked-specification/agent/browser/Location");
Object.defineProperty(exports, "LocationTrigger", { enumerable: true, get: function () { return Location_1.LocationTrigger; } });
const Fs = __importStar(require("fs"));
const Path = __importStar(require("path"));
const ConnectionToHeroClient_1 = __importDefault(require("./connections/ConnectionToHeroClient"));
const DefaultSessionRegistry_1 = __importDefault(require("./dbs/DefaultSessionRegistry"));
const NetworkDb_1 = __importDefault(require("./dbs/NetworkDb"));
const env_1 = __importDefault(require("./env"));
const Session_1 = __importDefault(require("./lib/Session"));
exports.Session = Session_1.default;
const Tab_1 = __importDefault(require("./lib/Tab"));
exports.Tab = Tab_1.default;
const CoreServer_1 = __importDefault(require("./lib/CoreServer"));
exports.CoreServer = CoreServer_1.default;
const { log } = (0, Logger_1.default)(module);
const CloudflareChallengeDetector_1 = __importDefault(require("./lib/challenges/CloudflareChallengeDetector"));
class HeroCore extends eventUtils_1.TypedEventEmitter {
    get defaultUnblockedPlugins() {
        // bindFunctions reads this getter in the constructor, before the pool exists
        return this.pool?.plugins ?? [];
    }
    set defaultUnblockedPlugins(value) {
        this.pool.plugins = value;
    }
    get dataDir() {
        // the constructor always sets it
        return this.options.dataDir;
    }
    constructor(options = {}) {
        super();
        this.options = options;
        this.connections = new Set();
        this.corePluginsById = {};
        this.isClosing = null;
        this.clearIdleConnectionsAfterMillis = -1;
        this.isStarting = null;
        this.utilityBrowserContext = null;
        (0, utils_1.bindFunctions)(this);
        this.id = HeroCore.idCounter++;
        const dataDir = options.dataDir ?? HeroCore.dataDir;
        if (!dataDir)
            throw new Error('Hero Core needs a dataDir: set options.dataDir or ULX_DATA_DIR.');
        options.dataDir = Path.isAbsolute(dataDir) ? dataDir : Path.join(process.cwd(), dataDir);
        options.disableSessionPersistence ??= env_1.default.disableSessionPersistence;
        try {
            Fs.mkdirSync(`${options.dataDir}`, { recursive: true });
        }
        catch { }
        this.sessionRegistry =
            options.sessionRegistry ??
                new DefaultSessionRegistry_1.default(Path.join(this.dataDir, 'hero-sessions'));
        this.networkDb = new NetworkDb_1.default(this.dataDir);
        try {
            this.corePluginsById = { ...(HeroCore.defaultCorePluginsById ?? {}) };
            this.pool = new Pool_1.default({
                certificateStore: this.networkDb.certificates,
                dataDir: this.dataDir,
                logger: log.createChild(module),
                maxConcurrentAgents: options.maxConcurrentClientCount,
                maxConcurrentAgentsPerBrowser: options.maxConcurrentClientsPerBrowser,
                plugins: options.defaultUnblockedPlugins ?? HeroCore.defaultUnblockedPlugins,
            });
            this.setMaxListeners(this.pool.maxConcurrentAgents + 2);
            this.pool.addEventEmitter(this, [
                'all-browsers-closed',
                'browser-has-no-open-windows',
                'browser-launched',
            ]);
            this.pool.addEventEmitter(HeroCore.events, [
                'all-browsers-closed',
                'browser-has-no-open-windows',
                'browser-launched',
            ]);
        }
        catch (error) {
            this.networkDb.close();
            throw error;
        }
        HeroCore.instances.push(this);
    }
    /**
     * Adds a client's connection. Pass `{ trusted: true }` only for a connection the program that runs Core makes to
     * itself, such as a TransportBridge to a Hero in the same process. CoreServer never sets it.
     */
    addConnection(transportToClient, options) {
        if (this.isClosing)
            throw new Error('Cannot add a connection to a closed Core');
        transportToClient ??= new EmittingTransportToClient_1.default();
        const connection = new ConnectionToHeroClient_1.default(transportToClient, this, options);
        connection.once('disconnected', () => this.connections.delete(connection));
        this.connections.add(connection);
        return connection;
    }
    /**
     * Resolves a client-provided sessionDbDirectory against Core's dataDir. Throws if it is outside the dataDir,
     * unless HeroCore.allowSessionDbDirectoryOutsideDataDir is true.
     */
    resolveSessionDbDirectory(sessionDbDirectory) {
        return this.resolveInsideDataDir(sessionDbDirectory, 'sessionDbDirectory', 'allowSessionDbDirectoryOutsideDataDir');
    }
    /**
     * Resolves the folders of a session's unpacked Chrome extensions against Core's dataDir and checks that each has
     * a manifest.json. Throws if a folder is outside the dataDir, unless HeroCore.allowExtensionsOutsideDataDir is true.
     */
    resolveExtensionPaths(extensions) {
        if (!Array.isArray(extensions) || extensions.some(x => typeof x !== 'string' || !x)) {
            throw new Error('The extensions option must be a list of folder paths.');
        }
        const resolved = new Set();
        for (const extension of extensions) {
            const path = this.resolveInsideDataDir(extension, 'extension folder', 'allowExtensionsOutsideDataDir');
            if (!Fs.existsSync(Path.join(path, 'manifest.json'))) {
                throw new Error(`The extension folder (${extension}) has no manifest.json. Hero loads unpacked extensions: give the folder that holds manifest.json.`);
            }
            resolved.add(Fs.realpathSync(path));
        }
        return [...resolved];
    }
    getUtilityContext() {
        if (this.utilityBrowserContext)
            return this.utilityBrowserContext;
        const pending = this.pool
            .getBrowser(default_browser_emulator_1.default.default(), `utility-${this.id}`, {}, {
            showChrome: false,
            displayMode: 'headless',
        })
            .then(browser => browser.newContext({ logger: log, isIncognito: true }));
        this.utilityBrowserContext = pending;
        void pending.catch(() => {
            if (this.utilityBrowserContext === pending)
                this.utilityBrowserContext = null;
        });
        return pending;
    }
    async start() {
        if (this.isClosing)
            throw new Error('Cannot start a closed Core');
        if (this.isStarting)
            return this.isStarting;
        HeroCore.registerSignals(this.options.shouldShutdownOnSignals);
        const startLogId = log.info('Core.start', {
            options: this.options,
            sessionId: null,
        });
        this.isStarting = this.pool.start();
        await this.isStarting;
        log.info('Core started', {
            sessionId: null,
            parentLogId: startLogId,
            dataDir: this.dataDir,
        });
    }
    async close() {
        if (this.isClosing)
            return this.isClosing;
        const isClosing = new Resolvable_1.default();
        this.isClosing = isClosing.promise;
        this.isStarting = null;
        const idx = HeroCore.instances.indexOf(this);
        if (idx >= 0)
            HeroCore.instances.splice(idx, 1);
        const logid = log.info('Core.shutdown');
        let shutDownErrors = [];
        try {
            shutDownErrors = await Promise.all([
                ...[...this.connections].map(x => x.disconnect().catch(err => err)),
                this.utilityBrowserContext?.then(x => x.close()).catch(err => err),
            ]);
            shutDownErrors.push(...(await Session_1.default.closeForCore(this)));
            await this.pool?.close().catch(err => shutDownErrors.push(err));
            shutDownErrors = shutDownErrors.filter(Boolean);
            this.utilityBrowserContext = null;
            this.networkDb?.close();
            await this.sessionRegistry?.shutdown().catch(err => {
                if (err)
                    shutDownErrors.push(err);
            });
            isClosing.resolve();
        }
        catch (error) {
            isClosing.reject(error);
        }
        finally {
            this.emit('close');
            log.info('Core.shutdownComplete', {
                parentLogId: logid,
                sessionId: null,
                errors: shutDownErrors.length ? shutDownErrors : undefined,
            });
        }
        return isClosing.promise;
    }
    use(PluginObject) {
        let Plugins;
        if (typeof PluginObject === 'string') {
            Plugins = (0, requirePlugins_1.default)(PluginObject);
        }
        else {
            Plugins = (0, extractPlugins_1.default)(PluginObject);
        }
        for (const Plugin of Plugins) {
            if (Plugin.type === IPluginTypes_1.PluginTypes.CorePlugin) {
                this.corePluginsById[Plugin.id] = Plugin;
            }
        }
    }
    resolveInsideDataDir(path, name, allowFlag) {
        const envName = allowFlag === 'allowExtensionsOutsideDataDir'
            ? 'ULX_ALLOW_EXTENSIONS_OUTSIDE_DATA_DIR'
            : 'ULX_ALLOW_SESSION_DB_DIRECTORY_OUTSIDE_DATA_DIR';
        const dataDir = Path.resolve(this.dataDir);
        const resolved = Path.resolve(dataDir, path);
        if (HeroCore[allowFlag])
            return resolved;
        // compare real paths too, so a symlink inside the dataDir can't point outside. A path that doesn't exist yet (a
        // new sessionDbDirectory) is checked through its closest existing parent.
        const checks = [
            [dataDir, resolved],
            [realpathOfClosestExisting(dataDir), realpathOfClosestExisting(resolved)],
        ];
        for (const [dir, target] of checks) {
            const relative = Path.relative(dir, target);
            const isInside = relative === '' || (relative.split(Path.sep)[0] !== '..' && !Path.isAbsolute(relative));
            if (!isInside) {
                throw new Error(`The ${name} (${path}) must be inside Core's data directory (${dataDir}). An operator can allow other directories with HeroCore.${allowFlag} = true or ${envName}=true.`);
            }
        }
        return resolved;
    }
    static async start(options = {}) {
        // this method only creates a single core. To create multiple, you can create them individually, but you usually want a single core
        const core = this.instances[0] ?? new HeroCore(options);
        try {
            await core.start();
        }
        catch (error) {
            await core.close().catch(() => null);
            throw error;
        }
        return core;
    }
    static addConnection(transportToClient, options) {
        if (!this.instances.length) {
            new HeroCore();
        }
        return this.instances[0].addConnection(transportToClient, options);
    }
    static async shutdown() {
        if (this.isShuttingDown)
            return this.isShuttingDown;
        ShutdownHandler_1.default.unregister(this.shutdown);
        this.isShutdownRegistered = false;
        // close() removes each instance from the list: iterate a copy
        this.isShuttingDown = Promise.allSettled([...this.instances].map(x => x.close()));
        try {
            await this.isShuttingDown;
        }
        finally {
            // shared only while in progress, so a Core started later can be shut down too
            this.isShuttingDown = null;
        }
        if (this.onShutdown)
            this.onShutdown();
    }
    static use(PluginObject) {
        let Plugins;
        if (typeof PluginObject === 'string') {
            Plugins = (0, requirePlugins_1.default)(PluginObject);
        }
        else {
            Plugins = (0, extractPlugins_1.default)(PluginObject);
        }
        for (const Plugin of Plugins) {
            if (Plugin.type === IPluginTypes_1.PluginTypes.CorePlugin) {
                this.defaultCorePluginsById[Plugin.id] = Plugin;
            }
        }
    }
    static registerSignals(shouldShutdownOnSignals = true) {
        if (!this.isShutdownRegistered)
            ShutdownHandler_1.default.disableSignals = !shouldShutdownOnSignals;
        if (this.didRegisterSignals) {
            // shutdown() unregisters its callback: register it again for a Core that starts after a shutdown
            if (!this.isShutdownRegistered)
                ShutdownHandler_1.default.register(this.shutdown);
            this.isShutdownRegistered = true;
            return;
        }
        this.didRegisterSignals = true;
        this.isShutdownRegistered = true;
        this.shutdown = this.shutdown.bind(this);
        ShutdownHandler_1.default.register(this.shutdown);
        if (process.env.NODE_ENV !== 'test') {
            process.on('uncaughtExceptionMonitor', (error, origin) => {
                if (!error || error[Logger_1.hasBeenLoggedSymbol])
                    return;
                log.error('UnhandledError(fatal)', { error, origin, sessionId: null });
            });
            process.on('unhandledRejection', (error) => {
                if (!error || error[Logger_1.hasBeenLoggedSymbol])
                    return;
                log.error('UnhandledRejection', { error, sessionId: null });
            });
        }
    }
}
// The allow* switches below start from their ULX_ALLOW_* environment variables (see core/env.ts), read when this
// module loads. A value set in code wins.
/**
 * Lets a client ask Core to load (require) plugins by module name or path. Off by default: Core only loads
 * plugins registered on it with HeroCore.use(). Turn it on only when every client that connects to Core is trusted
 * to run code on the machine running Core.
 */
HeroCore.allowDynamicPluginLoading = env_1.default.allowDynamicPluginLoading ?? false;
/**
 * A session's sessionDbDirectory must be inside Core's dataDir unless this is true.
 * Turn it on only when every client that connects to Core is trusted with the file system of the machine running Core.
 */
HeroCore.allowSessionDbDirectoryOutsideDataDir = env_1.default.allowSessionDbDirectoryOutsideDataDir ?? false;
/**
 * The unpacked Chrome extensions a session loads (its `extensions` option) must be inside Core's dataDir unless this
 * is true. An extension runs code in the browser, so turn it on only when every client that connects to Core is
 * trusted with the file system of the machine running Core.
 */
HeroCore.allowExtensionsOutsideDataDir = env_1.default.allowExtensionsOutsideDataDir ?? false;
/**
 * A connection can only drive the sessions it created, and resume or read another session only with that
 * session's sessionToken, unless this is true. Turn it on only when every client that connects to Core is trusted
 * with every session.
 */
HeroCore.allowSessionAccessFromAnyConnection = env_1.default.allowSessionAccessFromAnyConnection ?? false;
/**
 * A client cannot choose how Core launches Chrome (the browserEngine, its executablePath and launchArguments,
 * proxyPort, noChromeSandbox, useRemoteDebuggingPort and allowExternalDriver) unless this is true. Turn it on only
 * when every client that connects to Core is trusted to run programs on the machine running Core.
 */
HeroCore.allowClientLaunchOptions = env_1.default.allowClientLaunchOptions ?? false;
/**
 * A tab opens only http, https, data and about:blank urls unless this is true. Turn it on only when every client
 * that connects to Core is trusted to read the files of the machine running Core.
 */
HeroCore.allowAnyNavigationScheme = env_1.default.allowAnyNavigationScheme ?? false;
/** Core plugins every session gets. The ad blocker only activates for a session that sets `blockAds`. */
HeroCore.defaultCorePluginsById = {
    [ad_blocker_plugin_1.default.id]: ad_blocker_plugin_1.default,
};
HeroCore.events = new eventUtils_1.TypedEventEmitter();
HeroCore.defaultUnblockedPlugins = [
    default_browser_emulator_1.default,
    default_human_emulator_1.default,
];
/**
 * Recognise challenge pages (interstitials and widgets). Add your own detectors to this list. See
 * docs/advanced-concepts/challenges.md.
 */
HeroCore.challengeDetectors = [new CloudflareChallengeDetector_1.default()];
HeroCore.dataDir = env_1.default.dataDir;
HeroCore.instances = [];
HeroCore.isShutdownRegistered = false;
HeroCore.idCounter = 0;
HeroCore.isShuttingDown = null;
exports.default = HeroCore;
/** The real path of a path that may not exist yet: the real path of its closest existing parent, plus the rest. */
function realpathOfClosestExisting(path) {
    let existing = path;
    // lstat, so a symlink that points nowhere is not skipped: realpath then throws
    while (!Fs.lstatSync(existing, { throwIfNoEntry: false })) {
        const parent = Path.dirname(existing);
        if (parent === existing)
            return path;
        existing = parent;
    }
    return Path.join(Fs.realpathSync(existing), Path.relative(existing, path));
}
//# sourceMappingURL=index.js.map