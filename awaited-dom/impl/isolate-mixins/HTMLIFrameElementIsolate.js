"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const HTMLIFrameElementIsolate_1 = __importDefault(require("../../base/isolate-mixins/HTMLIFrameElementIsolate"));
const create_1 = require("../create");
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
class HTMLIFrameElementIsolate extends HTMLIFrameElementIsolate_1.default {
    get contentDocument() {
        const { awaitedPath, awaitedOptions } = (0, exports.getState)(this);
        return (0, create_1.createSuperDocument)(awaitedPath.addProperty(this, 'contentDocument'), awaitedOptions);
    }
    get featurePolicy() {
        const { awaitedPath, awaitedOptions } = (0, exports.getState)(this);
        return (0, create_1.createFeaturePolicy)(awaitedPath.addProperty(this, 'featurePolicy'), awaitedOptions);
    }
    get sandbox() {
        const { awaitedPath, awaitedOptions } = (0, exports.getState)(this);
        return (0, create_1.createDOMTokenList)(awaitedPath.addProperty(this, 'sandbox'), awaitedOptions);
    }
}
exports.default = HTMLIFrameElementIsolate;
//# sourceMappingURL=HTMLIFrameElementIsolate.js.map