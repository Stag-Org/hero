"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.HTMLLabelElementConstantKeys = exports.HTMLLabelElementPropertyKeys = exports.nodeFactory = exports.awaitedHandler = exports.setState = exports.getState = void 0;
exports.HTMLLabelElementGenerator = HTMLLabelElementGenerator;
const AwaitedHandler_1 = require("../AwaitedHandler");
const inspectInstanceProperties_1 = require("../inspectInstanceProperties");
const StateMachine_1 = require("../StateMachine");
const NodeFactory_1 = require("../NodeFactory");
const HTMLElement_1 = require("./HTMLElement");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
exports.awaitedHandler = new AwaitedHandler_1.default('HTMLLabelElement', exports.getState, exports.setState);
exports.nodeFactory = new NodeFactory_1.default(exports.getState, exports.setState, exports.awaitedHandler);
function HTMLLabelElementGenerator(HTMLElement) {
    return class HTMLLabelElement extends HTMLElement {
        constructor() {
            super();
            (0, exports.setState)(this, {
                createInstanceName: 'createHTMLLabelElement',
            });
        }
        // properties
        get control() {
            throw new Error('HTMLLabelElement.control getter not implemented');
        }
        get form() {
            throw new Error('HTMLLabelElement.form getter not implemented');
        }
        get htmlFor() {
            return exports.awaitedHandler.getProperty(this, 'htmlFor', false);
        }
        then(onfulfilled, onrejected) {
            return exports.nodeFactory.createInstanceWithNodePointer(this).then(onfulfilled, onrejected);
        }
        [Symbol.for('nodejs.util.inspect.custom')]() {
            return (0, inspectInstanceProperties_1.default)(this, exports.HTMLLabelElementPropertyKeys, exports.HTMLLabelElementConstantKeys);
        }
    };
}
exports.HTMLLabelElementPropertyKeys = [...HTMLElement_1.HTMLElementPropertyKeys, 'control', 'form', 'htmlFor'];
exports.HTMLLabelElementConstantKeys = [...HTMLElement_1.HTMLElementConstantKeys];
//# sourceMappingURL=HTMLLabelElement.js.map