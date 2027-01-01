"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const ImageBitmap_1 = require("../../base/official-klasses/ImageBitmap");
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
const ImageBitmapBaseClass = (0, ImageBitmap_1.ImageBitmapGenerator)();
class ImageBitmap extends ImageBitmapBaseClass {
}
exports.default = ImageBitmap;
//# sourceMappingURL=ImageBitmap.js.map