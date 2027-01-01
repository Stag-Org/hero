"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const Blob_1 = require("../../base/official-klasses/Blob");
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
const BlobBaseClass = (0, Blob_1.BlobGenerator)();
class Blob extends BlobBaseClass {
}
exports.default = Blob;
//# sourceMappingURL=Blob.js.map