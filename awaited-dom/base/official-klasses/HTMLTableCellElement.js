"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.HTMLTableCellElementConstantKeys = exports.HTMLTableCellElementPropertyKeys = exports.nodeFactory = exports.awaitedHandler = exports.setState = exports.getState = void 0;
exports.HTMLTableCellElementGenerator = HTMLTableCellElementGenerator;
const AwaitedHandler_1 = __importDefault(require("../AwaitedHandler"));
const inspectInstanceProperties_1 = __importDefault(require("../inspectInstanceProperties"));
const StateMachine_1 = __importDefault(require("../StateMachine"));
const NodeFactory_1 = __importDefault(require("../NodeFactory"));
const HTMLElement_1 = require("./HTMLElement");
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
exports.awaitedHandler = new AwaitedHandler_1.default('HTMLTableCellElement', exports.getState, exports.setState);
exports.nodeFactory = new NodeFactory_1.default(exports.getState, exports.setState, exports.awaitedHandler);
function HTMLTableCellElementGenerator(HTMLElement) {
    return class HTMLTableCellElement extends HTMLElement {
        constructor() {
            super();
            (0, exports.setState)(this, {
                createInstanceName: 'createHTMLTableCellElement',
            });
        }
        then(onfulfilled, onrejected) {
            return exports.nodeFactory.createInstanceWithNodePointer(this).then(onfulfilled, onrejected);
        }
        [Symbol.for('nodejs.util.inspect.custom')]() {
            return (0, inspectInstanceProperties_1.default)(this, exports.HTMLTableCellElementPropertyKeys, exports.HTMLTableCellElementConstantKeys);
        }
    };
}
exports.HTMLTableCellElementPropertyKeys = [...HTMLElement_1.HTMLElementPropertyKeys];
exports.HTMLTableCellElementConstantKeys = [...HTMLElement_1.HTMLElementConstantKeys];
//# sourceMappingURL=HTMLTableCellElement.js.map