"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const Response_1 = require("../../base/official-klasses/Response");
const create_1 = require("../create");
const Body_1 = __importDefault(require("../official-mixins/Body"));
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
const ResponseBaseClass = (0, Response_1.ResponseGenerator)(Body_1.default);
class Response extends ResponseBaseClass {
    constructor(_body, _init) {
        super(_body, _init);
    }
    // properties
    get headers() {
        const { awaitedPath, awaitedOptions } = (0, exports.getState)(this);
        return (0, create_1.createHeaders)(awaitedPath.addProperty(this, 'headers'), awaitedOptions);
    }
}
exports.default = Response;
//# sourceMappingURL=Response.js.map