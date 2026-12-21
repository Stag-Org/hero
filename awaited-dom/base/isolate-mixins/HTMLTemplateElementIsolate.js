"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.HTMLTemplateElementIsolateConstantKeys = exports.HTMLTemplateElementIsolatePropertyKeys = exports.awaitedHandler = exports.setState = exports.getState = void 0;
const AwaitedHandler_1 = require("../AwaitedHandler");
const StateMachine_1 = require("../StateMachine");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
exports.awaitedHandler = new AwaitedHandler_1.default('HTMLTemplateElementIsolate', exports.getState, exports.setState);
class HTMLTemplateElementIsolate {
    get content() {
        throw new Error('HTMLTemplateElementIsolate.content getter not implemented');
    }
}
exports.default = HTMLTemplateElementIsolate;
exports.HTMLTemplateElementIsolatePropertyKeys = ['content'];
exports.HTMLTemplateElementIsolateConstantKeys = [];
//# sourceMappingURL=HTMLTemplateElementIsolate.js.map