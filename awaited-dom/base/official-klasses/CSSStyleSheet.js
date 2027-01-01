"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.CSSStyleSheetConstantKeys = exports.CSSStyleSheetPropertyKeys = exports.awaitedHandler = exports.setState = exports.getState = void 0;
exports.CSSStyleSheetGenerator = CSSStyleSheetGenerator;
const AwaitedHandler_1 = __importDefault(require("../AwaitedHandler"));
const inspectInstanceProperties_1 = __importDefault(require("../inspectInstanceProperties"));
const StateMachine_1 = __importDefault(require("../StateMachine"));
const StyleSheet_1 = require("./StyleSheet");
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
exports.awaitedHandler = new AwaitedHandler_1.default('CSSStyleSheet', exports.getState, exports.setState);
function CSSStyleSheetGenerator(StyleSheet) {
    return class CSSStyleSheet extends StyleSheet {
        constructor() {
            super();
        }
        // properties
        get cssRules() {
            throw new Error('CSSStyleSheet.cssRules getter not implemented');
        }
        get ownerRule() {
            throw new Error('CSSStyleSheet.ownerRule getter not implemented');
        }
        // methods
        deleteRule(index) {
            return exports.awaitedHandler.runMethod(this, 'deleteRule', [index]);
        }
        insertRule(rule, index) {
            return exports.awaitedHandler.runMethod(this, 'insertRule', [rule, index]);
        }
        [Symbol.for('nodejs.util.inspect.custom')]() {
            return (0, inspectInstanceProperties_1.default)(this, exports.CSSStyleSheetPropertyKeys, exports.CSSStyleSheetConstantKeys);
        }
    };
}
exports.CSSStyleSheetPropertyKeys = [...StyleSheet_1.StyleSheetPropertyKeys, 'cssRules', 'ownerRule'];
exports.CSSStyleSheetConstantKeys = [...StyleSheet_1.StyleSheetConstantKeys];
//# sourceMappingURL=CSSStyleSheet.js.map