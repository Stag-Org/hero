"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.HTMLPreElementConstantKeys = exports.HTMLPreElementPropertyKeys = exports.nodeFactory = exports.awaitedHandler = exports.setState = exports.getState = void 0;
exports.HTMLPreElementGenerator = HTMLPreElementGenerator;
const AwaitedHandler_1 = require("../AwaitedHandler");
const inspectInstanceProperties_1 = require("../inspectInstanceProperties");
const StateMachine_1 = require("../StateMachine");
const NodeFactory_1 = require("../NodeFactory");
const HTMLElement_1 = require("./HTMLElement");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
exports.awaitedHandler = new AwaitedHandler_1.default('HTMLPreElement', exports.getState, exports.setState);
exports.nodeFactory = new NodeFactory_1.default(exports.getState, exports.setState, exports.awaitedHandler);
function HTMLPreElementGenerator(HTMLElement) {
    return class HTMLPreElement extends HTMLElement {
        constructor() {
            super();
            (0, exports.setState)(this, {
                createInstanceName: 'createHTMLPreElement',
            });
        }
        // properties
        get width() {
            return exports.awaitedHandler.getProperty(this, 'width', false);
        }
        then(onfulfilled, onrejected) {
            return exports.nodeFactory.createInstanceWithNodePointer(this).then(onfulfilled, onrejected);
        }
        [Symbol.for('nodejs.util.inspect.custom')]() {
            return (0, inspectInstanceProperties_1.default)(this, exports.HTMLPreElementPropertyKeys, exports.HTMLPreElementConstantKeys);
        }
    };
}
exports.HTMLPreElementPropertyKeys = [...HTMLElement_1.HTMLElementPropertyKeys, 'width'];
exports.HTMLPreElementConstantKeys = [...HTMLElement_1.HTMLElementConstantKeys];
//# sourceMappingURL=HTMLPreElement.js.map