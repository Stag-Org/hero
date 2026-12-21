"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const LinkStyle_1 = require("../../base/official-mixins/LinkStyle");
const create_1 = require("../create");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
class LinkStyle extends LinkStyle_1.default {
    get sheet() {
        const { awaitedPath, awaitedOptions } = (0, exports.getState)(this);
        return (0, create_1.createSuperStyleSheet)(awaitedPath.addProperty(this, 'sheet'), awaitedOptions);
    }
}
exports.default = LinkStyle;
//# sourceMappingURL=LinkStyle.js.map