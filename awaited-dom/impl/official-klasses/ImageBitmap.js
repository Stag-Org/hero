"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const ImageBitmap_1 = require("../../base/official-klasses/ImageBitmap");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const ImageBitmapBaseClass = (0, ImageBitmap_1.ImageBitmapGenerator)();
class ImageBitmap extends ImageBitmapBaseClass {
}
exports.default = ImageBitmap;
//# sourceMappingURL=ImageBitmap.js.map