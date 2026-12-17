"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const CSSStyleDeclaration_1 = require("../../base/official-klasses/CSSStyleDeclaration");
const create_1 = require("../create");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const CSSStyleDeclarationBaseClass = (0, CSSStyleDeclaration_1.CSSStyleDeclarationGenerator)();
class CSSStyleDeclaration extends CSSStyleDeclarationBaseClass {
    get parentRule() {
        const { awaitedPath, awaitedOptions } = (0, exports.getState)(this);
        return (0, create_1.createCSSRule)(awaitedPath.addProperty(this, 'parentRule'), awaitedOptions);
    }
}
exports.default = CSSStyleDeclaration;
//# sourceMappingURL=CSSStyleDeclaration.js.map