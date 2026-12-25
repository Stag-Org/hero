"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.HTMLLegendElementIsolateConstantKeys = exports.HTMLLegendElementIsolatePropertyKeys = exports.awaitedHandler = exports.setState = exports.getState = void 0;
const AwaitedHandler_1 = __importDefault(require("../AwaitedHandler"));
const StateMachine_1 = __importDefault(require("../StateMachine"));
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
exports.awaitedHandler = new AwaitedHandler_1.default('HTMLLegendElementIsolate', exports.getState, exports.setState);
class HTMLLegendElementIsolate {
    get align() {
        return exports.awaitedHandler.getProperty(this, 'align', false);
    }
    get form() {
        throw new Error('HTMLLegendElementIsolate.form getter not implemented');
    }
}
exports.default = HTMLLegendElementIsolate;
exports.HTMLLegendElementIsolatePropertyKeys = ['align', 'form'];
exports.HTMLLegendElementIsolateConstantKeys = [];
//# sourceMappingURL=HTMLLegendElementIsolate.js.map