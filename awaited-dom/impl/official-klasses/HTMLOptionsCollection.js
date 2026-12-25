"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const HTMLOptionsCollection_1 = require("../../base/official-klasses/HTMLOptionsCollection");
const HTMLCollection_1 = __importDefault(require("./HTMLCollection"));
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
const HTMLOptionsCollectionBaseClass = (0, HTMLOptionsCollection_1.HTMLOptionsCollectionGenerator)(HTMLCollection_1.default);
class HTMLOptionsCollection extends HTMLOptionsCollectionBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLOptionsCollection;
//# sourceMappingURL=HTMLOptionsCollection.js.map