"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.TextTrackCueListConstantKeys = exports.TextTrackCueListPropertyKeys = exports.awaitedIterator = exports.nodeFactory = exports.awaitedHandler = exports.setState = exports.getState = void 0;
exports.TextTrackCueListGenerator = TextTrackCueListGenerator;
const AwaitedHandler_1 = require("../AwaitedHandler");
const inspectInstanceProperties_1 = require("../inspectInstanceProperties");
const StateMachine_1 = require("../StateMachine");
const AwaitedIterator_1 = require("../AwaitedIterator");
const NodeFactory_1 = require("../NodeFactory");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
exports.awaitedHandler = new AwaitedHandler_1.default('TextTrackCueList', exports.getState, exports.setState);
exports.nodeFactory = new NodeFactory_1.default(exports.getState, exports.setState, exports.awaitedHandler);
exports.awaitedIterator = new AwaitedIterator_1.default(exports.getState, exports.setState, exports.awaitedHandler);
function TextTrackCueListGenerator() {
    return class TextTrackCueList {
        constructor() {
            (0, exports.setState)(this, {
                createInstanceName: 'createTextTrackCueList',
                createIterableName: 'createTextTrackCue',
            });
        }
        // properties
        get length() {
            return exports.awaitedHandler.getProperty(this, 'length', false);
        }
        // methods
        getCueById(id) {
            throw new Error('TextTrackCueList.getCueById not implemented');
        }
        then(onfulfilled, onrejected) {
            return exports.nodeFactory.createInstanceWithNodePointer(this).then(onfulfilled, onrejected);
        }
        [Symbol.iterator]() {
            return exports.awaitedIterator.iterateNodePointers(this);
        }
        [Symbol.for('nodejs.util.inspect.custom')]() {
            return (0, inspectInstanceProperties_1.default)(this, exports.TextTrackCueListPropertyKeys, exports.TextTrackCueListConstantKeys);
        }
    };
}
exports.TextTrackCueListPropertyKeys = ['length'];
exports.TextTrackCueListConstantKeys = [];
//# sourceMappingURL=TextTrackCueList.js.map