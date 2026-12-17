"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const OffscreenCanvas_1 = require("../../base/official-klasses/OffscreenCanvas");
const create_1 = require("../create");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const OffscreenCanvasBaseClass = (0, OffscreenCanvas_1.OffscreenCanvasGenerator)();
class OffscreenCanvas extends OffscreenCanvasBaseClass {
    transferToImageBitmap() {
        const { awaitedPath, awaitedOptions } = (0, exports.getState)(this);
        return (0, create_1.createImageBitmap)(awaitedPath.addMethod(this, 'transferToImageBitmap'), awaitedOptions);
    }
}
exports.default = OffscreenCanvas;
//# sourceMappingURL=OffscreenCanvas.js.map