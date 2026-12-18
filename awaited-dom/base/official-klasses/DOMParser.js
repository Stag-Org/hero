"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.DOMParserConstantKeys = exports.DOMParserPropertyKeys = exports.awaitedHandler = exports.setState = exports.getState = void 0;
exports.DOMParserGenerator = DOMParserGenerator;
const AwaitedHandler_1 = require("../AwaitedHandler");
const inspectInstanceProperties_1 = require("../inspectInstanceProperties");
const StateMachine_1 = require("../StateMachine");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
exports.awaitedHandler = new AwaitedHandler_1.default('DOMParser', exports.getState, exports.setState);
function DOMParserGenerator() {
    return class DOMParser {
        constructor() {
        }
        // methods
        parseFromString(str, type) {
            throw new Error('DOMParser.parseFromString not implemented');
        }
        [Symbol.for('nodejs.util.inspect.custom')]() {
            return (0, inspectInstanceProperties_1.default)(this, exports.DOMParserPropertyKeys, exports.DOMParserConstantKeys);
        }
    };
}
exports.DOMParserPropertyKeys = [];
exports.DOMParserConstantKeys = [];
//# sourceMappingURL=DOMParser.js.map