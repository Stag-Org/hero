"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.DocumentTypeConstantKeys = exports.DocumentTypePropertyKeys = exports.nodeFactory = exports.awaitedHandler = exports.setState = exports.getState = void 0;
exports.DocumentTypeGenerator = DocumentTypeGenerator;
const AwaitedHandler_1 = require("../AwaitedHandler");
const inspectInstanceProperties_1 = require("../inspectInstanceProperties");
const StateMachine_1 = require("../StateMachine");
const NodeFactory_1 = require("../NodeFactory");
const Node_1 = require("./Node");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
exports.awaitedHandler = new AwaitedHandler_1.default('DocumentType', exports.getState, exports.setState);
exports.nodeFactory = new NodeFactory_1.default(exports.getState, exports.setState, exports.awaitedHandler);
function DocumentTypeGenerator(Node) {
    return class DocumentType extends Node {
        constructor() {
            super();
            (0, exports.setState)(this, {
                createInstanceName: 'createDocumentType',
            });
        }
        // properties
        get name() {
            return exports.awaitedHandler.getProperty(this, 'name', false);
        }
        get publicId() {
            return exports.awaitedHandler.getProperty(this, 'publicId', false);
        }
        get systemId() {
            return exports.awaitedHandler.getProperty(this, 'systemId', false);
        }
        then(onfulfilled, onrejected) {
            return exports.nodeFactory.createInstanceWithNodePointer(this).then(onfulfilled, onrejected);
        }
        [Symbol.for('nodejs.util.inspect.custom')]() {
            return (0, inspectInstanceProperties_1.default)(this, exports.DocumentTypePropertyKeys, exports.DocumentTypeConstantKeys);
        }
    };
}
exports.DocumentTypePropertyKeys = [...Node_1.NodePropertyKeys, 'name', 'publicId', 'systemId'];
exports.DocumentTypeConstantKeys = [...Node_1.NodeConstantKeys];
//# sourceMappingURL=DocumentType.js.map