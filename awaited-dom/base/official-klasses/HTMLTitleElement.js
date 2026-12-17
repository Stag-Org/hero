"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.HTMLTitleElementConstantKeys = exports.HTMLTitleElementPropertyKeys = exports.nodeFactory = exports.awaitedHandler = exports.setState = exports.getState = void 0;
exports.HTMLTitleElementGenerator = HTMLTitleElementGenerator;
const AwaitedHandler_1 = require("../AwaitedHandler");
const inspectInstanceProperties_1 = require("../inspectInstanceProperties");
const StateMachine_1 = require("../StateMachine");
const NodeFactory_1 = require("../NodeFactory");
const HTMLElement_1 = require("./HTMLElement");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
exports.awaitedHandler = new AwaitedHandler_1.default('HTMLTitleElement', exports.getState, exports.setState);
exports.nodeFactory = new NodeFactory_1.default(exports.getState, exports.setState, exports.awaitedHandler);
function HTMLTitleElementGenerator(HTMLElement) {
    return class HTMLTitleElement extends HTMLElement {
        constructor() {
            super();
            (0, exports.setState)(this, {
                createInstanceName: 'createHTMLTitleElement',
            });
        }
        // properties
        get text() {
            return exports.awaitedHandler.getProperty(this, 'text', false);
        }
        then(onfulfilled, onrejected) {
            return exports.nodeFactory.createInstanceWithNodePointer(this).then(onfulfilled, onrejected);
        }
        [Symbol.for('nodejs.util.inspect.custom')]() {
            return (0, inspectInstanceProperties_1.default)(this, exports.HTMLTitleElementPropertyKeys, exports.HTMLTitleElementConstantKeys);
        }
    };
}
exports.HTMLTitleElementPropertyKeys = [...HTMLElement_1.HTMLElementPropertyKeys, 'text'];
exports.HTMLTitleElementConstantKeys = [...HTMLElement_1.HTMLElementConstantKeys];
//# sourceMappingURL=HTMLTitleElement.js.map