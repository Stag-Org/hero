"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.HTMLDocumentConstantKeys = exports.HTMLDocumentPropertyKeys = exports.awaitedHandler = exports.setState = exports.getState = void 0;
exports.HTMLDocumentGenerator = HTMLDocumentGenerator;
const AwaitedHandler_1 = require("../AwaitedHandler");
const inspectInstanceProperties_1 = require("../inspectInstanceProperties");
const StateMachine_1 = require("../StateMachine");
const Document_1 = require("./Document");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
exports.awaitedHandler = new AwaitedHandler_1.default('HTMLDocument', exports.getState, exports.setState);
function HTMLDocumentGenerator(Document) {
    return class HTMLDocument extends Document {
        constructor() {
            super();
        }
        [Symbol.for('nodejs.util.inspect.custom')]() {
            return (0, inspectInstanceProperties_1.default)(this, exports.HTMLDocumentPropertyKeys, exports.HTMLDocumentConstantKeys);
        }
    };
}
exports.HTMLDocumentPropertyKeys = [...Document_1.DocumentPropertyKeys];
exports.HTMLDocumentConstantKeys = [...Document_1.DocumentConstantKeys];
//# sourceMappingURL=HTMLDocument.js.map