"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.HTMLTimeElementIsolateConstantKeys = exports.HTMLTimeElementIsolatePropertyKeys = exports.awaitedHandler = exports.setState = exports.getState = void 0;
const AwaitedHandler_1 = require("../AwaitedHandler");
const StateMachine_1 = require("../StateMachine");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
exports.awaitedHandler = new AwaitedHandler_1.default('HTMLTimeElementIsolate', exports.getState, exports.setState);
class HTMLTimeElementIsolate {
    get dateTime() {
        return exports.awaitedHandler.getProperty(this, 'dateTime', false);
    }
}
exports.default = HTMLTimeElementIsolate;
exports.HTMLTimeElementIsolatePropertyKeys = ['dateTime'];
exports.HTMLTimeElementIsolateConstantKeys = [];
//# sourceMappingURL=HTMLTimeElementIsolate.js.map