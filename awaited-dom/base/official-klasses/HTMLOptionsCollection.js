"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.HTMLOptionsCollectionConstantKeys = exports.HTMLOptionsCollectionPropertyKeys = exports.awaitedHandler = exports.setState = exports.getState = void 0;
exports.HTMLOptionsCollectionGenerator = HTMLOptionsCollectionGenerator;
const AwaitedHandler_1 = __importDefault(require("../AwaitedHandler"));
const inspectInstanceProperties_1 = __importDefault(require("../inspectInstanceProperties"));
const StateMachine_1 = __importDefault(require("../StateMachine"));
const HTMLCollection_1 = require("./HTMLCollection");
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
exports.awaitedHandler = new AwaitedHandler_1.default('HTMLOptionsCollection', exports.getState, exports.setState);
function HTMLOptionsCollectionGenerator(HTMLCollection) {
    return class HTMLOptionsCollection extends HTMLCollection {
        constructor() {
            super();
            // proxy supports indexed property access
            const proxy = new Proxy(this, {
                get(target, prop) {
                    if (prop in target) {
                        // @ts-ignore
                        const value = target[prop];
                        if (typeof value === 'function')
                            return value.bind(target);
                        return value;
                    }
                    if (typeof prop === 'string' && /^(0|[1-9]\d*)$/.test(prop))
                        return target.item(Number(prop));
                    // delegate to string indexer
                    if (typeof prop === 'string') {
                        return target.namedItem(prop);
                    }
                },
            });
            return proxy;
        }
        [Symbol.for('nodejs.util.inspect.custom')]() {
            return (0, inspectInstanceProperties_1.default)(this, exports.HTMLOptionsCollectionPropertyKeys, exports.HTMLOptionsCollectionConstantKeys);
        }
    };
}
exports.HTMLOptionsCollectionPropertyKeys = [...HTMLCollection_1.HTMLCollectionPropertyKeys];
exports.HTMLOptionsCollectionConstantKeys = [...HTMLCollection_1.HTMLCollectionConstantKeys];
//# sourceMappingURL=HTMLOptionsCollection.js.map