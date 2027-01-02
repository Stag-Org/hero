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
const Fs = __importStar(require("fs"));
const Path = __importStar(require("path"));
const dirUtils_1 = require("../lib/dirUtils");
const fileUtils_1 = require("../lib/fileUtils");
const Callsite_1 = __importDefault(require("../lib/Callsite"));
class UlixeeConfig {
    static get global() {
        this.globalConfig ??= new UlixeeConfig(this.globalConfigDirectory);
        return this.globalConfig;
    }
    get configPath() {
        return Path.join(this.directoryPath, 'config.json');
    }
    constructor(directoryPath) {
        this.directoryPath = directoryPath;
        if (Fs.existsSync(this.configPath)) {
            const data = JSON.parse(Fs.readFileSync(this.configPath, 'utf8'));
            if (data.datastoreOutDir) {
                this.datastoreOutDir = Path.isAbsolute(data.datastoreOutDir)
                    ? data.datastoreOutDir
                    : Path.resolve(this.directoryPath, data.datastoreOutDir);
            }
        }
    }
    async save() {
        await Fs.promises.mkdir(this.directoryPath, { recursive: true });
        return (0, fileUtils_1.safeOverwriteFile)(this.configPath, JSON.stringify(this.getData(), null, 2));
    }
    getData() {
        return {
            datastoreOutDir: this.datastoreOutDir,
        };
    }
    static load(runtimeLocation) {
        runtimeLocation = this.useRuntimeLocationDefaults(runtimeLocation);
        const key = this.getLocationKey(runtimeLocation);
        if (!this.cachedConfigObjects[key]) {
            const directory = this.findConfigDirectory(runtimeLocation);
            // never null here: findConfigDirectory defaults to the global directory
            if (!directory || directory === this.globalConfigDirectory)
                return UlixeeConfig.global;
            const config = new UlixeeConfig(directory);
            if (this.isCacheEnabled)
                this.cachedConfigObjects[key] = config;
            return config;
        }
        return this.cachedConfigObjects[key];
    }
    static findConfigDirectory(runtimeLocation, defaultToGlobal = true) {
        if (!runtimeLocation && process.env.NODE_ENV === 'test' && process.env.HERO_TEST_ROOT) {
            return defaultToGlobal ? this.globalConfigDirectory : null;
        }
        runtimeLocation = this.useRuntimeLocationDefaults(runtimeLocation);
        const key = this.getLocationKey(runtimeLocation);
        if (!this.cachedConfigLocations[key]) {
            const configDirectory = this.traverseDirectories(runtimeLocation, defaultToGlobal);
            if (this.isCacheEnabled)
                this.cachedConfigLocations[key] = configDirectory;
            return configDirectory;
        }
        return this.cachedConfigLocations[key];
    }
    static useRuntimeLocationDefaults(runtimeLocation) {
        return {
            entrypoint: runtimeLocation?.entrypoint ?? Callsite_1.default.getEntrypoint(),
            workingDirectory: runtimeLocation?.workingDirectory ?? process.cwd(),
        };
    }
    static getLocationKey(runtimeLocation) {
        return `${runtimeLocation.workingDirectory}_${runtimeLocation.entrypoint}`;
    }
    static traverseDirectories(runtimeLocation, defaultToGlobal) {
        const { entrypoint, workingDirectory } = runtimeLocation;
        // look up hierarchy from the entrypoint of the script
        let currentPath = Path.dirname(entrypoint);
        do {
            const configPath = this.hasConfigDirectory(currentPath);
            if (configPath)
                return configPath;
            const upDirectory = Path.dirname(currentPath);
            if (upDirectory === currentPath)
                break;
            currentPath = upDirectory;
        } while (currentPath.length && Fs.existsSync(currentPath));
        const configPath = this.hasConfigDirectory(workingDirectory);
        if (configPath)
            return configPath;
        if (!defaultToGlobal)
            return null;
        // global directory is the working directory
        return this.globalConfigDirectory;
    }
    static hasConfigDirectory(path) {
        const pathToCheck = Path.normalize(Path.join(path, this.configDirectoryName));
        if (Fs.existsSync(pathToCheck) && Fs.statSync(pathToCheck).isDirectory())
            return pathToCheck;
        return undefined;
    }
}
UlixeeConfig.isCacheEnabled = process.env.NODE_ENV === 'production';
UlixeeConfig.globalConfigDirectory = Path.join((0, dirUtils_1.getDataDirectory)(), 'ulixee');
UlixeeConfig.configDirectoryName = '.ulixee';
UlixeeConfig.cachedConfigLocations = {};
UlixeeConfig.cachedConfigObjects = {};
exports.default = UlixeeConfig;
//# sourceMappingURL=index.js.map