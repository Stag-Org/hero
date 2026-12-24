"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.HTMLTableCaptionElementConstantKeys = exports.HTMLTableCaptionElementPropertyKeys = exports.nodeFactory = exports.awaitedHandler = exports.setState = exports.getState = void 0;
exports.HTMLTableCaptionElementGenerator = HTMLTableCaptionElementGenerator;
const AwaitedHandler_1 = require("../AwaitedHandler");
const inspectInstanceProperties_1 = require("../inspectInstanceProperties");
const StateMachine_1 = require("../StateMachine");
const NodeFactory_1 = require("../NodeFactory");
const HTMLElement_1 = require("./HTMLElement");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
exports.awaitedHandler = new AwaitedHandler_1.default('HTMLTableCaptionElement', exports.getState, exports.setState);
exports.nodeFactory = new NodeFactory_1.default(exports.getState, exports.setState, exports.awaitedHandler);
function HTMLTableCaptionElementGenerator(HTMLElement) {
    return class HTMLTableCaptionElement extends HTMLElement {
        constructor() {
            super();
            (0, exports.setState)(this, {
                createInstanceName: 'createHTMLTableCaptionElement',
            });
        }
        then(onfulfilled, onrejected) {
            return exports.nodeFactory.createInstanceWithNodePointer(this).then(onfulfilled, onrejected);
        }
        [Symbol.for('nodejs.util.inspect.custom')]() {
            return (0, inspectInstanceProperties_1.default)(this, exports.HTMLTableCaptionElementPropertyKeys, exports.HTMLTableCaptionElementConstantKeys);
        }
    };
}
exports.HTMLTableCaptionElementPropertyKeys = [...HTMLElement_1.HTMLElementPropertyKeys];
exports.HTMLTableCaptionElementConstantKeys = [...HTMLElement_1.HTMLElementConstantKeys];
//# sourceMappingURL=HTMLTableCaptionElement.js.map