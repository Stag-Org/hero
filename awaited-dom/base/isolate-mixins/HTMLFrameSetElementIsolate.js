"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.HTMLFrameSetElementIsolateConstantKeys = exports.HTMLFrameSetElementIsolatePropertyKeys = exports.awaitedHandler = exports.setState = exports.getState = void 0;
const AwaitedHandler_1 = __importDefault(require("../AwaitedHandler"));
const StateMachine_1 = __importDefault(require("../StateMachine"));
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
exports.awaitedHandler = new AwaitedHandler_1.default('HTMLFrameSetElementIsolate', exports.getState, exports.setState);
class HTMLFrameSetElementIsolate {
    get cols() {
        return exports.awaitedHandler.getProperty(this, 'cols', false);
    }
    get rows() {
        return exports.awaitedHandler.getProperty(this, 'rows', false);
    }
}
exports.default = HTMLFrameSetElementIsolate;
exports.HTMLFrameSetElementIsolatePropertyKeys = ['cols', 'rows'];
exports.HTMLFrameSetElementIsolateConstantKeys = [];
//# sourceMappingURL=HTMLFrameSetElementIsolate.js.map