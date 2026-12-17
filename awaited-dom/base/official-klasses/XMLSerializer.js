"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.XMLSerializerConstantKeys = exports.XMLSerializerPropertyKeys = exports.awaitedHandler = exports.setState = exports.getState = void 0;
exports.XMLSerializerGenerator = XMLSerializerGenerator;
const AwaitedHandler_1 = require("../AwaitedHandler");
const inspectInstanceProperties_1 = require("../inspectInstanceProperties");
const StateMachine_1 = require("../StateMachine");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
exports.awaitedHandler = new AwaitedHandler_1.default('XMLSerializer', exports.getState, exports.setState);
function XMLSerializerGenerator() {
    return class XMLSerializer {
        constructor() {
        }
        // methods
        serializeToString(root) {
            return exports.awaitedHandler.runMethod(this, 'serializeToString', [root]);
        }
        [Symbol.for('nodejs.util.inspect.custom')]() {
            return (0, inspectInstanceProperties_1.default)(this, exports.XMLSerializerPropertyKeys, exports.XMLSerializerConstantKeys);
        }
    };
}
exports.XMLSerializerPropertyKeys = [];
exports.XMLSerializerConstantKeys = [];
//# sourceMappingURL=XMLSerializer.js.map