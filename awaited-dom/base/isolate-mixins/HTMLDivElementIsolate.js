"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.HTMLDivElementIsolateConstantKeys = exports.HTMLDivElementIsolatePropertyKeys = exports.awaitedHandler = exports.setState = exports.getState = void 0;
const AwaitedHandler_1 = __importDefault(require("../AwaitedHandler"));
const StateMachine_1 = __importDefault(require("../StateMachine"));
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
exports.awaitedHandler = new AwaitedHandler_1.default('HTMLDivElementIsolate', exports.getState, exports.setState);
class HTMLDivElementIsolate {
    get align() {
        return exports.awaitedHandler.getProperty(this, 'align', false);
    }
}
exports.default = HTMLDivElementIsolate;
exports.HTMLDivElementIsolatePropertyKeys = ['align'];
exports.HTMLDivElementIsolateConstantKeys = [];
//# sourceMappingURL=HTMLDivElementIsolate.js.map