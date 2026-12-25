"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const HTMLElementIsolate_1 = __importDefault(require("../../base/isolate-mixins/HTMLElementIsolate"));
const create_1 = require("../create");
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
class HTMLElementIsolate extends HTMLElementIsolate_1.default {
    get offsetParent() {
        const { awaitedPath, awaitedOptions } = (0, exports.getState)(this);
        return (0, create_1.createSuperElement)(awaitedPath.addProperty(this, 'offsetParent'), awaitedOptions);
    }
}
exports.default = HTMLElementIsolate;
//# sourceMappingURL=HTMLElementIsolate.js.map