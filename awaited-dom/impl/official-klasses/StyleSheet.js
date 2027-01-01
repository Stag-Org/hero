"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const StyleSheet_1 = require("../../base/official-klasses/StyleSheet");
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
const StyleSheetBaseClass = (0, StyleSheet_1.StyleSheetGenerator)();
class StyleSheet extends StyleSheetBaseClass {
}
exports.default = StyleSheet;
//# sourceMappingURL=StyleSheet.js.map