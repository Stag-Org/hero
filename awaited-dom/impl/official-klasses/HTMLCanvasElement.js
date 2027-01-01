"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const HTMLCanvasElement_1 = require("../../base/official-klasses/HTMLCanvasElement");
const create_1 = require("../create");
const HTMLElement_1 = __importDefault(require("./HTMLElement"));
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
const HTMLCanvasElementBaseClass = (0, HTMLCanvasElement_1.HTMLCanvasElementGenerator)(HTMLElement_1.default);
class HTMLCanvasElement extends HTMLCanvasElementBaseClass {
    constructor() {
        super();
    }
    // methods
    captureStream(frameRequestRate) {
        const { awaitedPath, awaitedOptions } = (0, exports.getState)(this);
        return (0, create_1.createMediaStream)(awaitedPath.addMethod(this, 'captureStream', frameRequestRate), awaitedOptions);
    }
    transferControlToOffscreen() {
        const { awaitedPath, awaitedOptions } = (0, exports.getState)(this);
        return (0, create_1.createOffscreenCanvas)(awaitedPath.addMethod(this, 'transferControlToOffscreen'), awaitedOptions);
    }
}
exports.default = HTMLCanvasElement;
//# sourceMappingURL=HTMLCanvasElement.js.map