"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RequestSession = exports.MitmProxy = void 0;
const MitmProxy_1 = __importDefault(require("./lib/MitmProxy"));
exports.MitmProxy = MitmProxy_1.default;
const RequestSession_1 = __importDefault(require("./handlers/RequestSession"));
exports.RequestSession = RequestSession_1.default;
//# sourceMappingURL=index.js.map