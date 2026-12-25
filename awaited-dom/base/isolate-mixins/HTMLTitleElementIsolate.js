"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.HTMLTitleElementIsolateConstantKeys = exports.HTMLTitleElementIsolatePropertyKeys = exports.awaitedHandler = exports.setState = exports.getState = void 0;
const AwaitedHandler_1 = __importDefault(require("../AwaitedHandler"));
const StateMachine_1 = __importDefault(require("../StateMachine"));
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
exports.awaitedHandler = new AwaitedHandler_1.default('HTMLTitleElementIsolate', exports.getState, exports.setState);
class HTMLTitleElementIsolate {
    get text() {
        return exports.awaitedHandler.getProperty(this, 'text', false);
    }
}
exports.default = HTMLTitleElementIsolate;
exports.HTMLTitleElementIsolatePropertyKeys = ['text'];
exports.HTMLTitleElementIsolateConstantKeys = [];
//# sourceMappingURL=HTMLTitleElementIsolate.js.map