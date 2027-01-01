"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.CorePlugin = exports.ClientPlugin = void 0;
const ClientPlugin_1 = __importDefault(require("./lib/ClientPlugin"));
exports.ClientPlugin = ClientPlugin_1.default;
const CorePlugin_1 = __importDefault(require("./lib/CorePlugin"));
exports.CorePlugin = CorePlugin_1.default;
exports.default = { ClientPlugin: ClientPlugin_1.default, CorePlugin: CorePlugin_1.default };
//# sourceMappingURL=index.js.map