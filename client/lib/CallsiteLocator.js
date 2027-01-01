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
const Callsite_1 = __importDefault(require("@stag-org/commons/lib/Callsite"));
const Path = __importStar(require("path"));
const AwaitedDomPath = require
    .resolve('@stag-org/awaited-dom/package.json')
    .replace('package.json', '');
const HeroLibPath = require.resolve('./Hero').replace(/\/Hero\.(?:ts|js)/, '');
class CallsiteLocator {
    constructor(entrypoint = Callsite_1.default.getEntrypoint()) {
        this.entrypoint = entrypoint;
    }
    getCurrent() {
        const stack = Callsite_1.default.getSourceCodeLocation(module.filename);
        let stackLines = [];
        let lastIndexOfEntrypoint = -1;
        for (const callsite of stack) {
            const { filename } = callsite;
            if (!filename)
                continue;
            if (CallsiteLocator.ignoreModulePaths.some(x => filename.startsWith(x))) {
                continue;
            }
            if (CallsiteLocator.ignoreModulePathFragments.some(x => filename.includes(x))) {
                continue;
            }
            if (filename.endsWith(this.entrypoint)) {
                lastIndexOfEntrypoint = stackLines.length;
            }
            stackLines.push(callsite);
        }
        if (lastIndexOfEntrypoint >= 0)
            stackLines = stackLines.slice(0, lastIndexOfEntrypoint + 1);
        return stackLines;
    }
}
CallsiteLocator.ignoreModulePaths = ['node:internal', AwaitedDomPath, HeroLibPath];
// an ES module's frames are file URLs, with / on Windows too
CallsiteLocator.ignoreModulePathFragments = [
    ...new Set([`${Path.sep}node_modules`, '/node_modules']),
];
exports.default = CallsiteLocator;
//# sourceMappingURL=CallsiteLocator.js.map