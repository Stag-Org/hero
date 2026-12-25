"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const Selection_1 = require("../../base/official-klasses/Selection");
const create_1 = require("../create");
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
const SelectionBaseClass = (0, Selection_1.SelectionGenerator)();
class Selection extends SelectionBaseClass {
    get anchorNode() {
        const { awaitedPath, awaitedOptions } = (0, exports.getState)(this);
        return (0, create_1.createSuperNode)(awaitedPath.addProperty(this, 'anchorNode'), awaitedOptions);
    }
    get focusNode() {
        const { awaitedPath, awaitedOptions } = (0, exports.getState)(this);
        return (0, create_1.createSuperNode)(awaitedPath.addProperty(this, 'focusNode'), awaitedOptions);
    }
    // methods
    getRangeAt(index) {
        const { awaitedPath, awaitedOptions } = (0, exports.getState)(this);
        return (0, create_1.createRange)(awaitedPath.addMethod(this, 'getRangeAt', index), awaitedOptions);
    }
}
exports.default = Selection;
//# sourceMappingURL=Selection.js.map