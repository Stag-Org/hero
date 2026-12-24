"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const ElementCSSInlineStyle_1 = require("../../base/official-mixins/ElementCSSInlineStyle");
const create_1 = require("../create");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
class ElementCSSInlineStyle extends ElementCSSInlineStyle_1.default {
    get style() {
        const { awaitedPath, awaitedOptions } = (0, exports.getState)(this);
        return (0, create_1.createCSSStyleDeclaration)(awaitedPath.addProperty(this, 'style'), awaitedOptions);
    }
}
exports.default = ElementCSSInlineStyle;
//# sourceMappingURL=ElementCSSInlineStyle.js.map