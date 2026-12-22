"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const File_1 = require("../../base/official-klasses/File");
const Blob_1 = require("./Blob");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const FileBaseClass = (0, File_1.FileGenerator)(Blob_1.default);
class File extends FileBaseClass {
    constructor(_fileBits, _fileName, _options) {
        super(_fileBits, _fileName, _options);
    }
}
exports.default = File;
//# sourceMappingURL=File.js.map