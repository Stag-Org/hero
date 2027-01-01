"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = requirePlugins;
const extractPlugins_1 = __importDefault(require("./extractPlugins"));
const filterPlugins_1 = __importDefault(require("./filterPlugins"));
const byPath = {};
function requirePlugins(path, pluginType) {
    if (!byPath[path]) {
        byPath[path] = [];
        byPath[path] = (0, extractPlugins_1.default)(require(resolvePluginPath(path)));
    }
    return (pluginType ? (0, filterPlugins_1.default)(byPath[path], pluginType) : byPath[path]);
}
/**
 * A plugin package is a dependency of the app, not of this package. Node finds it from here only when the
 * install hoists it next to Hero; with an isolated install (pnpm's default) it is found from the app's main
 * module or working directory instead (#59).
 */
function resolvePluginPath(path) {
    try {
        return require.resolve(path);
    }
    catch (error) {
        if (error.code !== 'MODULE_NOT_FOUND')
            throw error;
        const appDirs = [require.main?.path, process.cwd()].filter(Boolean);
        try {
            return require.resolve(path, { paths: appDirs });
        }
        catch {
            throw error;
        }
    }
}
//# sourceMappingURL=requirePlugins.js.map