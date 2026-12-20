"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.HTMLTitleElementIsolateConstantKeys = exports.HTMLTitleElementIsolatePropertyKeys = exports.awaitedHandler = exports.setState = exports.getState = void 0;
const AwaitedHandler_1 = require("../AwaitedHandler");
const StateMachine_1 = require("../StateMachine");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
exports.awaitedHandler = new AwaitedHandler_1.default('HTMLTitleElementIsolate', exports.getState, exports.setState);
class HTMLTitleElementIsolate {
    get text() {
        return exports.awaitedHandler.getProperty(this, 'text', false);
    }
}
exports.default = HTMLTitleElementIsolate;
exports.HTMLTitleElementIsolatePropertyKeys = ['text'];
exports.HTMLTitleElementIsolateConstantKeys = [];
//# sourceMappingURL=HTMLTitleElementIsolate.js.map