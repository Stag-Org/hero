"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const LinkStyle_1 = __importDefault(require("../../base/official-mixins/LinkStyle"));
const create_1 = require("../create");
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
class LinkStyle extends LinkStyle_1.default {
    get sheet() {
        const { awaitedPath, awaitedOptions } = (0, exports.getState)(this);
        return (0, create_1.createSuperStyleSheet)(awaitedPath.addProperty(this, 'sheet'), awaitedOptions);
    }
}
exports.default = LinkStyle;
//# sourceMappingURL=LinkStyle.js.map