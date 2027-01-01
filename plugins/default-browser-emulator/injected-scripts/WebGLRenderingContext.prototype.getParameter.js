"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.main = main;
const UNMASKED_VENDOR_WEBGL = 37445;
const UNMASKED_RENDERER_WEBGL = 37446;
function main({ args, utils: { ReflectCached, replaceFunction, replaceGetter }, }) {
    const parameters = args.parameters ??
        (args.extensions || args.shaderPrecisionFormats || args.webGl2Parameters ? {} : args);
    const Float32ArrayCached = self.Float32Array;
    const Int32ArrayCached = self.Int32Array;
    const isView = ArrayBuffer.isView;
    const toLowerCase = String.prototype.toLowerCase;
    const lower = (value) => ReflectCached.apply(toLowerCase, value, []);
    const activatedDebugInfo = new WeakSet();
    const precisionFormats = new WeakMap();
    function toEnums(argArray, count) {
        const enums = [];
        try {
            for (let i = 0; i < count; i += 1)
                enums[i] = argArray[i] >>> 0;
        }
        catch {
            return undefined;
        }
        return enums;
    }
    function nameSet(names) {
        if (!names)
            return null;
        const set = new Set();
        for (const name of names)
            set.add(lower(name));
        set.add('webgl_debug_renderer_info');
        return set;
    }
    const contexts = [
        {
            prototype: self.WebGLRenderingContext?.prototype,
            parameters,
            extensions: nameSet(args.extensions),
        },
        {
            prototype: self.WebGL2RenderingContext?.prototype,
            parameters: { ...parameters, ...args.webGl2Parameters },
            extensions: nameSet(args.webGl2Extensions),
        },
    ];
    for (const context of contexts) {
        if (!context.prototype)
            continue;
        const allowedExtensions = context.extensions;
        const contextParameters = context.parameters;
        replaceFunction(context.prototype, 'getExtension', (target, thisArg, argArray) => {
            if (!argArray.length || typeof argArray[0] === 'symbol') {
                return ReflectCached.apply(target, thisArg, argArray);
            }
            const name = String(argArray[0]);
            if (allowedExtensions && !allowedExtensions.has(lower(name))) {
                return ReflectCached.apply(target, thisArg, ['']);
            }
            const result = ReflectCached.apply(target, thisArg, [name]);
            if (result && lower(name) === 'webgl_debug_renderer_info')
                activatedDebugInfo.add(thisArg);
            return result;
        });
        if (allowedExtensions) {
            replaceFunction(context.prototype, 'getSupportedExtensions', (target, thisArg, argArray) => {
                const result = ReflectCached.apply(target, thisArg, argArray);
                if (!result)
                    return result;
                const supported = [];
                for (let i = 0; i < result.length; i += 1) {
                    if (allowedExtensions.has(lower(result[i])))
                        supported[supported.length] = result[i];
                }
                return supported;
            });
        }
        replaceFunction(context.prototype, 'getParameter', (target, thisArg, argArray) => {
            const enums = argArray.length >= 1 ? toEnums(argArray, 1) : undefined;
            if (!enums)
                return ReflectCached.apply(target, thisArg, argArray);
            const result = ReflectCached.apply(target, thisArg, enums);
            if (result === null || result === undefined)
                return result;
            const parameter = enums[0];
            if ((parameter === UNMASKED_VENDOR_WEBGL || parameter === UNMASKED_RENDERER_WEBGL) &&
                !activatedDebugInfo.has(thisArg)) {
                return result;
            }
            const value = contextParameters[parameter];
            if (value === undefined)
                return result;
            if (isView(result)) {
                return result instanceof Int32ArrayCached
                    ? new Int32ArrayCached(value)
                    : new Float32ArrayCached(value);
            }
            return value;
        });
        if (args.shaderPrecisionFormats) {
            const formats = args.shaderPrecisionFormats;
            replaceFunction(context.prototype, 'getShaderPrecisionFormat', (target, thisArg, argArray) => {
                const enums = argArray.length >= 2 ? toEnums(argArray, 2) : undefined;
                if (!enums)
                    return ReflectCached.apply(target, thisArg, argArray);
                const result = ReflectCached.apply(target, thisArg, enums);
                if (result) {
                    const format = formats[`${enums[0]},${enums[1]}`];
                    if (format)
                        precisionFormats.set(result, format);
                }
                return result;
            });
        }
    }
    const precisionPrototype = self.WebGLShaderPrecisionFormat?.prototype;
    if (args.shaderPrecisionFormats && precisionPrototype) {
        const getters = ['rangeMin', 'rangeMax', 'precision'];
        for (let index = 0; index < getters.length; index += 1) {
            replaceGetter(precisionPrototype, getters[index], (target, thisArg) => {
                const result = ReflectCached.apply(target, thisArg, []);
                const format = precisionFormats.get(thisArg);
                return format ? format[index] : result;
            });
        }
    }
}
