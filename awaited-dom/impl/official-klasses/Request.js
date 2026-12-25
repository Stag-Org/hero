"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const Request_1 = require("../../base/official-klasses/Request");
const create_1 = require("../create");
const Body_1 = __importDefault(require("../official-mixins/Body"));
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
const RequestBaseClass = (0, Request_1.RequestGenerator)(Body_1.default);
class Request extends RequestBaseClass {
    constructor(_input, _init) {
        super(_input, _init);
    }
    // properties
    get headers() {
        const { awaitedPath, awaitedOptions } = (0, exports.getState)(this);
        return (0, create_1.createHeaders)(awaitedPath.addProperty(this, 'headers'), awaitedOptions);
    }
}
exports.default = Request;
//# sourceMappingURL=Request.js.map