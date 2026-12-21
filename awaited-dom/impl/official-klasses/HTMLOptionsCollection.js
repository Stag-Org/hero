"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const HTMLOptionsCollection_1 = require("../../base/official-klasses/HTMLOptionsCollection");
const HTMLCollection_1 = require("./HTMLCollection");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const HTMLOptionsCollectionBaseClass = (0, HTMLOptionsCollection_1.HTMLOptionsCollectionGenerator)(HTMLCollection_1.default);
class HTMLOptionsCollection extends HTMLOptionsCollectionBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLOptionsCollection;
//# sourceMappingURL=HTMLOptionsCollection.js.map