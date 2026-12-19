"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const HTMLElement_1 = require("../../base/official-klasses/HTMLElement");
const create_1 = require("../create");
const Element_1 = require("./Element");
const ElementCSSInlineStyle_1 = require("../official-mixins/ElementCSSInlineStyle");
const ElementContentEditable_1 = require("../official-mixins/ElementContentEditable");
const HTMLOrSVGElement_1 = require("../official-mixins/HTMLOrSVGElement");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const HTMLElementBaseClass = (0, HTMLElement_1.HTMLElementGenerator)(Element_1.default, ElementCSSInlineStyle_1.default, ElementContentEditable_1.default, HTMLOrSVGElement_1.default);
class HTMLElement extends HTMLElementBaseClass {
    constructor() {
        super();
    }
    // properties
    get offsetParent() {
        const { awaitedPath, awaitedOptions } = (0, exports.getState)(this);
        return (0, create_1.createSuperElement)(awaitedPath.addProperty(this, 'offsetParent'), awaitedOptions);
    }
}
exports.default = HTMLElement;
//# sourceMappingURL=HTMLElement.js.map