"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.HTMLAudioElementConstantKeys = exports.HTMLAudioElementPropertyKeys = exports.awaitedHandler = exports.setState = exports.getState = void 0;
exports.HTMLAudioElementGenerator = HTMLAudioElementGenerator;
const AwaitedHandler_1 = require("../AwaitedHandler");
const inspectInstanceProperties_1 = require("../inspectInstanceProperties");
const StateMachine_1 = require("../StateMachine");
const HTMLMediaElement_1 = require("./HTMLMediaElement");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
exports.awaitedHandler = new AwaitedHandler_1.default('HTMLAudioElement', exports.getState, exports.setState);
function HTMLAudioElementGenerator(HTMLMediaElement) {
    return class HTMLAudioElement extends HTMLMediaElement {
        constructor() {
            super();
        }
        [Symbol.for('nodejs.util.inspect.custom')]() {
            return (0, inspectInstanceProperties_1.default)(this, exports.HTMLAudioElementPropertyKeys, exports.HTMLAudioElementConstantKeys);
        }
    };
}
exports.HTMLAudioElementPropertyKeys = [...HTMLMediaElement_1.HTMLMediaElementPropertyKeys];
exports.HTMLAudioElementConstantKeys = [...HTMLMediaElement_1.HTMLMediaElementConstantKeys];
//# sourceMappingURL=HTMLAudioElement.js.map