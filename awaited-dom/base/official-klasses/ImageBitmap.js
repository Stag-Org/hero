"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ImageBitmapConstantKeys = exports.ImageBitmapPropertyKeys = exports.awaitedHandler = exports.setState = exports.getState = void 0;
exports.ImageBitmapGenerator = ImageBitmapGenerator;
const AwaitedHandler_1 = __importDefault(require("../AwaitedHandler"));
const inspectInstanceProperties_1 = __importDefault(require("../inspectInstanceProperties"));
const StateMachine_1 = __importDefault(require("../StateMachine"));
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
exports.awaitedHandler = new AwaitedHandler_1.default('ImageBitmap', exports.getState, exports.setState);
function ImageBitmapGenerator() {
    return class ImageBitmap {
        constructor() {
        }
        // properties
        get height() {
            return exports.awaitedHandler.getProperty(this, 'height', false);
        }
        get width() {
            return exports.awaitedHandler.getProperty(this, 'width', false);
        }
        // methods
        close() {
            return exports.awaitedHandler.runMethod(this, 'close', []);
        }
        [Symbol.for('nodejs.util.inspect.custom')]() {
            return (0, inspectInstanceProperties_1.default)(this, exports.ImageBitmapPropertyKeys, exports.ImageBitmapConstantKeys);
        }
    };
}
exports.ImageBitmapPropertyKeys = ['height', 'width'];
exports.ImageBitmapConstantKeys = [];
//# sourceMappingURL=ImageBitmap.js.map