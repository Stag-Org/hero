"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AudioTrackListConstantKeys = exports.AudioTrackListPropertyKeys = exports.awaitedIterator = exports.nodeFactory = exports.awaitedHandler = exports.setState = exports.getState = void 0;
exports.AudioTrackListGenerator = AudioTrackListGenerator;
const AwaitedHandler_1 = require("../AwaitedHandler");
const inspectInstanceProperties_1 = require("../inspectInstanceProperties");
const StateMachine_1 = require("../StateMachine");
const AwaitedIterator_1 = require("../AwaitedIterator");
const NodeFactory_1 = require("../NodeFactory");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
exports.awaitedHandler = new AwaitedHandler_1.default('AudioTrackList', exports.getState, exports.setState);
exports.nodeFactory = new NodeFactory_1.default(exports.getState, exports.setState, exports.awaitedHandler);
exports.awaitedIterator = new AwaitedIterator_1.default(exports.getState, exports.setState, exports.awaitedHandler);
function AudioTrackListGenerator() {
    return class AudioTrackList {
        constructor() {
            (0, exports.setState)(this, {
                createInstanceName: 'createAudioTrackList',
                createIterableName: 'createAudioTrack',
            });
        }
        // properties
        get length() {
            return exports.awaitedHandler.getProperty(this, 'length', false);
        }
        // methods
        getTrackById(id) {
            throw new Error('AudioTrackList.getTrackById not implemented');
        }
        then(onfulfilled, onrejected) {
            return exports.nodeFactory.createInstanceWithNodePointer(this).then(onfulfilled, onrejected);
        }
        [Symbol.iterator]() {
            return exports.awaitedIterator.iterateNodePointers(this);
        }
        [Symbol.for('nodejs.util.inspect.custom')]() {
            return (0, inspectInstanceProperties_1.default)(this, exports.AudioTrackListPropertyKeys, exports.AudioTrackListConstantKeys);
        }
    };
}
exports.AudioTrackListPropertyKeys = ['length'];
exports.AudioTrackListConstantKeys = [];
//# sourceMappingURL=AudioTrackList.js.map