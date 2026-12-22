"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const HTMLCollectionBaseIsolate_1 = require("../../base/isolate-mixins/HTMLCollectionBaseIsolate");
const create_1 = require("../create");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
class HTMLCollectionBaseIsolate extends HTMLCollectionBaseIsolate_1.default {
    item(index) {
        const { awaitedPath, awaitedOptions } = (0, exports.getState)(this);
        return (0, create_1.createSuperElement)(awaitedPath.addMethod(this, 'item', index), awaitedOptions);
    }
}
exports.default = HTMLCollectionBaseIsolate;
//# sourceMappingURL=HTMLCollectionBaseIsolate.js.map