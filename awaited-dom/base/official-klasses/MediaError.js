"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.MediaErrorConstantKeys = exports.MediaErrorPropertyKeys = exports.awaitedHandler = exports.setState = exports.getState = void 0;
exports.MediaErrorGenerator = MediaErrorGenerator;
const AwaitedHandler_1 = require("../AwaitedHandler");
const inspectInstanceProperties_1 = require("../inspectInstanceProperties");
const StateMachine_1 = require("../StateMachine");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
exports.awaitedHandler = new AwaitedHandler_1.default('MediaError', exports.getState, exports.setState);
function MediaErrorGenerator() {
    var _a;
    return _a = class MediaError {
            constructor() {
                this.MEDIA_ERR_ABORTED = 1;
                this.MEDIA_ERR_DECODE = 3;
                this.MEDIA_ERR_NETWORK = 2;
                this.MEDIA_ERR_SRC_NOT_SUPPORTED = 4;
            }
            [Symbol.for('nodejs.util.inspect.custom')]() {
                return (0, inspectInstanceProperties_1.default)(this, exports.MediaErrorPropertyKeys, exports.MediaErrorConstantKeys);
            }
        },
        _a.MEDIA_ERR_ABORTED = 1,
        _a.MEDIA_ERR_DECODE = 3,
        _a.MEDIA_ERR_NETWORK = 2,
        _a.MEDIA_ERR_SRC_NOT_SUPPORTED = 4,
        _a;
}
exports.MediaErrorPropertyKeys = [];
exports.MediaErrorConstantKeys = ['MEDIA_ERR_ABORTED', 'MEDIA_ERR_DECODE', 'MEDIA_ERR_NETWORK', 'MEDIA_ERR_SRC_NOT_SUPPORTED'];
//# sourceMappingURL=MediaError.js.map