"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const StyleSheet_1 = require("../../base/official-klasses/StyleSheet");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const StyleSheetBaseClass = (0, StyleSheet_1.StyleSheetGenerator)();
class StyleSheet extends StyleSheetBaseClass {
}
exports.default = StyleSheet;
//# sourceMappingURL=StyleSheet.js.map