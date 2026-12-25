"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const HTMLFieldSetElementIsolate_1 = __importDefault(require("../../base/isolate-mixins/HTMLFieldSetElementIsolate"));
const create_1 = require("../create");
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
class HTMLFieldSetElementIsolate extends HTMLFieldSetElementIsolate_1.default {
    get elements() {
        const { awaitedPath, awaitedOptions } = (0, exports.getState)(this);
        return (0, create_1.createSuperHTMLCollection)(awaitedPath.addProperty(this, 'elements'), awaitedOptions);
    }
    get form() {
        const { awaitedPath, awaitedOptions } = (0, exports.getState)(this);
        return (0, create_1.createHTMLFormElement)(awaitedPath.addProperty(this, 'form'), awaitedOptions);
    }
}
exports.default = HTMLFieldSetElementIsolate;
//# sourceMappingURL=HTMLFieldSetElementIsolate.js.map