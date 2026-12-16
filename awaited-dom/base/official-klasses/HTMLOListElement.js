"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.HTMLOListElementConstantKeys = exports.HTMLOListElementPropertyKeys = exports.nodeFactory = exports.awaitedHandler = exports.setState = exports.getState = void 0;
exports.HTMLOListElementGenerator = HTMLOListElementGenerator;
const AwaitedHandler_1 = require("../AwaitedHandler");
const inspectInstanceProperties_1 = require("../inspectInstanceProperties");
const StateMachine_1 = require("../StateMachine");
const NodeFactory_1 = require("../NodeFactory");
const HTMLElement_1 = require("./HTMLElement");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
exports.awaitedHandler = new AwaitedHandler_1.default('HTMLOListElement', exports.getState, exports.setState);
exports.nodeFactory = new NodeFactory_1.default(exports.getState, exports.setState, exports.awaitedHandler);
function HTMLOListElementGenerator(HTMLElement) {
    return class HTMLOListElement extends HTMLElement {
        constructor() {
            super();
            (0, exports.setState)(this, {
                createInstanceName: 'createHTMLOListElement',
            });
        }
        // properties
        get compact() {
            return exports.awaitedHandler.getProperty(this, 'compact', false);
        }
        get reversed() {
            return exports.awaitedHandler.getProperty(this, 'reversed', false);
        }
        get start() {
            return exports.awaitedHandler.getProperty(this, 'start', false);
        }
        get type() {
            return exports.awaitedHandler.getProperty(this, 'type', false);
        }
        then(onfulfilled, onrejected) {
            return exports.nodeFactory.createInstanceWithNodePointer(this).then(onfulfilled, onrejected);
        }
        [Symbol.for('nodejs.util.inspect.custom')]() {
            return (0, inspectInstanceProperties_1.default)(this, exports.HTMLOListElementPropertyKeys, exports.HTMLOListElementConstantKeys);
        }
    };
}
exports.HTMLOListElementPropertyKeys = [...HTMLElement_1.HTMLElementPropertyKeys, 'compact', 'reversed', 'start', 'type'];
exports.HTMLOListElementConstantKeys = [...HTMLElement_1.HTMLElementConstantKeys];
//# sourceMappingURL=HTMLOListElement.js.map