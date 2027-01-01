"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const SessionClosedOrMissingError_1 = __importDefault(require("@stag-org/commons/lib/SessionClosedOrMissingError"));
class CommandRunner {
    constructor(command, args, targets) {
        this.shouldRecord = true;
        const [targetName, method] = command.split('.');
        if (!targets[targetName]) {
            if (method === 'close' || (targetName === 'Events' && method === 'removeEventListener')) {
                this.runFn = () => Promise.resolve({});
                return;
            }
            if (!Object.prototype.hasOwnProperty.call(targets, targetName))
                throw new Error(`Target for command not available (${targetName}:${method})`);
        }
        const target = targets[targetName];
        if (!target) {
            throw new SessionClosedOrMissingError_1.default(`The requested command (${command}) references a ${targetName[0].toLowerCase() + targetName.slice(1)} that is closed or invalid.`);
        }
        if (!target.isAllowedCommand(method)) {
            throw new Error(`Command not allowed (${command}) on ${targetName}`);
        }
        const methods = target;
        this.runFn = async () => {
            if (!this.shouldRecord) {
                return await methods[`___${method}`](...args);
            }
            return await methods[method](...args);
        };
    }
}
exports.default = CommandRunner;
//# sourceMappingURL=CommandRunner.js.map