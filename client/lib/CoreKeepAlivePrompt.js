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
const ShutdownHandler_1 = __importDefault(require("@stag-org/commons/lib/ShutdownHandler"));
const readline = __importStar(require("readline"));
class CoreKeepAlivePrompt {
    constructor(message, onQuit) {
        this.onQuit = onQuit;
        this.cliPrompt = null;
        this.onKeypress = async (_chunk, key) => {
            if (key.name?.toLowerCase() === 'q' || (key.name?.toLowerCase() === 'c' && key.ctrl === true)) {
                try {
                    await this.onQuit();
                }
                catch (error) {
                    if (error instanceof IPendingWaitEvent_1.CanceledPromiseError)
                        return;
                    throw error;
                }
            }
        };
        this.close = this.close.bind(this);
        if (/yes|1|true/i.test(process.env.ULX_CLI_NOPROMPT ?? ''))
            return;
        this.message = `\n\n${message}\n\nPress Q or kill the CLI to exit and close Chrome:\n\n`;
        this.cliPrompt = readline.createInterface({
            input: process.stdin,
            output: process.stdout,
        });
        readline.emitKeypressEvents(process.stdin);
        process.stdin.setEncoding('utf8');
        if (process.stdin.isTTY)
            process.stdin.setRawMode(true);
        this.cliPrompt.setPrompt(this.message);
        process.stdin.on('keypress', this.onKeypress);
        ShutdownHandler_1.default.register(this.close);
        this.cliPrompt.prompt(true);
    }
    close() {
        ShutdownHandler_1.default.unregister(this.close);
        if (this.cliPrompt) {
            process.stdin.off('keypress', this.onKeypress);
            this.cliPrompt.close();
            this.cliPrompt = null;
        }
    }
}
exports.default = CoreKeepAlivePrompt;
//# sourceMappingURL=CoreKeepAlivePrompt.js.map