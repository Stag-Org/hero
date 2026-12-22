"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const CSSStyleSheetIsolate_1 = require("../../base/isolate-mixins/CSSStyleSheetIsolate");
const create_1 = require("../create");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
class CSSStyleSheetIsolate extends CSSStyleSheetIsolate_1.default {
    get cssRules() {
        const { awaitedPath, awaitedOptions } = (0, exports.getState)(this);
        return (0, create_1.createCSSRuleList)(awaitedPath.addProperty(this, 'cssRules'), awaitedOptions);
    }
    get ownerRule() {
        const { awaitedPath, awaitedOptions } = (0, exports.getState)(this);
        return (0, create_1.createCSSRule)(awaitedPath.addProperty(this, 'ownerRule'), awaitedOptions);
    }
}
exports.default = CSSStyleSheetIsolate;
//# sourceMappingURL=CSSStyleSheetIsolate.js.map