"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const Location_1 = require("../../base/official-klasses/Location");
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
const LocationBaseClass = (0, Location_1.LocationGenerator)();
class Location extends LocationBaseClass {
}
exports.default = Location;
//# sourceMappingURL=Location.js.map