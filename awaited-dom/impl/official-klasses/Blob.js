"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const Blob_1 = require("../../base/official-klasses/Blob");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const BlobBaseClass = (0, Blob_1.BlobGenerator)();
class Blob extends BlobBaseClass {
}
exports.default = Blob;
//# sourceMappingURL=Blob.js.map