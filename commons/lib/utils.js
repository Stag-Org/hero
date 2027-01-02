"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.assert = assert;
exports.toUrl = toUrl;
exports.isPortInUse = isPortInUse;
exports.isPortInUseOnHost = isPortInUseOnHost;
exports.escapeUnescapedChar = escapeUnescapedChar;
exports.pickRandom = pickRandom;
exports.getObjectFunctionProperties = getObjectFunctionProperties;
exports.bindFunctions = bindFunctions;
exports.createPromise = createPromise;
const net = __importStar(require("net"));
const node_events_1 = require("node:events");
const Resolvable_1 = __importDefault(require("./Resolvable"));
const eventUtils_1 = require("./eventUtils");
function assert(value, message, reject) {
    if (value)
        return;
    const error = new Error(message);
    if (reject) {
        reject(error);
    }
    else {
        throw error;
    }
}
function toUrl(hostOrUrlFragment, defaultProtocol = 'ws:') {
    if (!hostOrUrlFragment)
        return null;
    defaultProtocol = defaultProtocol.replaceAll('/', '');
    if (!hostOrUrlFragment.includes('://')) {
        hostOrUrlFragment = `${defaultProtocol}//${hostOrUrlFragment}`;
    }
    return new URL(hostOrUrlFragment);
}
async function isPortInUse(port) {
    if (await isPortInUseOnHost(port, 'localhost'))
        return true;
    try {
        return await isPortInUseOnHost(port, '::');
    }
    catch (error) {
        // An IPv4-only host cannot bind the IPv6 wildcard even on an unused port.
        const code = error.code;
        if (code === 'EAFNOSUPPORT' || code === 'EADDRNOTAVAIL')
            return false;
        throw error;
    }
}
function isPortInUseOnHost(port, host = 'localhost') {
    return new Promise((resolve, reject) => {
        const server = net.createServer();
        server.once('error', err => {
            if (err.code === 'EADDRINUSE') {
                resolve(true); // Port is in use
            }
            else {
                reject(err);
            }
            cleanup();
        });
        server.once('listening', () => {
            resolve(false);
            cleanup();
        });
        const cleanup = () => {
            server.removeAllListeners();
            server.unref();
            server.close();
        };
        server.listen(Number(port), host);
    });
}
function escapeUnescapedChar(str, char) {
    if (!char)
        return str;
    let offset = 0;
    let result = '';
    for (let i = str.indexOf(char); i !== -1; i = str.indexOf(char, offset)) {
        result += str.slice(offset, i);
        let start = i;
        while (start > 0 && str[start - 1] === '\\')
            start--;
        if ((i - start) % 2 === 0)
            result += '\\';
        result += char;
        offset = i + char.length;
    }
    return result + str.slice(offset);
}
function isClass(func) {
    // Class constructor is also a function
    if (!(func && func.constructor === Function) || func.prototype === undefined)
        return false;
    // This is a class that extends other class
    if (Function.prototype !== Object.getPrototypeOf(func))
        return true;
    // Usually a function will only have 'constructor' in the prototype
    return Object.getOwnPropertyNames(func.prototype).length > 1;
}
function pickRandom(array) {
    if (array.length === 1)
        return array[0];
    if (!array.length)
        throw new Error('Empty array provided to "pickRandom"');
    return array[Math.floor(Math.random() * array.length)];
}
const prototypeFunctionMap = new Map();
function getObjectFunctionProperties(object) {
    const cached = prototypeFunctionMap.get(object);
    if (cached)
        return cached;
    const functionKeys = new Set();
    for (const key of Reflect.ownKeys(object)) {
        if (key === 'constructor') {
            continue;
        }
        const descriptor = Reflect.getOwnPropertyDescriptor(object, key);
        if (descriptor &&
            typeof descriptor.value === 'function' &&
            descriptor.writable &&
            !isClass(descriptor.value)) {
            functionKeys.add(key);
        }
    }
    prototypeFunctionMap.set(object, functionKeys);
    return functionKeys;
}
const stoppingPoints = new Set([
    node_events_1.EventEmitter.prototype,
    Object.prototype,
    Object,
    Function.prototype,
    eventUtils_1.TypedEventEmitter,
]);
function bindFunctions(self) {
    let proto = Object.getPrototypeOf(self);
    const keys = new Set();
    while (proto && !stoppingPoints.has(proto)) {
        for (const key of getObjectFunctionProperties(proto)) {
            // ensure the last class to define the function is the one that gets bound
            if (keys.has(key))
                continue;
            keys.add(key);
            self[key] = self[key].bind(self);
        }
        proto = Object.getPrototypeOf(proto);
    }
}
function createPromise(timeoutMillis, timeoutMessage) {
    return new Resolvable_1.default(timeoutMillis, timeoutMessage);
}
//# sourceMappingURL=utils.js.map