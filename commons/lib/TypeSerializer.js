"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.stringifiedTypeSerializerClass = void 0;
exports.registerSerializableErrorType = registerSerializableErrorType;
const Types = {
    number: 'number',
    string: 'string',
    boolean: 'boolean',
    object: 'object',
    bigint: 'bigint',
    NaN: 'NaN',
    Infinity: 'Infinity',
    NegativeInfinity: '-Infinity',
    DateIso: 'DateIso',
    Undefined: 'Undefined',
    Buffer64: 'Buffer64',
    ArrayBuffer64: 'ArrayBuffer64',
    RegExp: 'RegExp',
    Map: 'Map',
    Set: 'Set',
    Error: 'Error',
    URL: 'URL',
};
class TypeSerializer {
    static parse(stringified, stackMarker = 'SERIALIZER') {
        // A JSON.parse reviver returning undefined deletes the array index. Revive
        // after parsing so explicit undefined arguments keep their slots.
        return this.revive(JSON.parse(stringified), undefined, stackMarker);
    }
    static revive(object, objectKey, stackMarker = 'SERIALIZER') {
        // revive children first, as JSON.parse does, so each value is revived once
        if (object && typeof object === Types.object) {
            object = Array.isArray(object)
                ? object.map(x => this.revive(x, undefined, stackMarker))
                : Object.fromEntries(Object.entries(object).map(([key, value]) => [
                    key,
                    this.revive(value, key, stackMarker),
                ]));
        }
        return this.reviver(stackMarker, objectKey, object);
    }
    static stringify(object, options) {
        const final = TypeSerializer.replace(object, options);
        return JSON.stringify(final, null, options?.format ? 2 : undefined);
    }
    static replace(object, options) {
        if (object === undefined || object === null)
            return object;
        // send an entry this side couldn't revive back as it came, so a reader that can revives it
        if (this.unrevivedEntries?.has(object))
            return this.replaceValues(object, options);
        const replaced = this.typeReplacer('', object, { sortKeys: options?.sortKeys });
        if (replaced !== object) {
            return replaced;
        }
        if (object && typeof object === Types.object) {
            if (Array.isArray(object)) {
                return object.map(x => x === undefined
                    ? { __type: Types.Undefined }
                    : this.replace(x, { sortKeys: options?.sortKeys }));
            }
            return this.escapeTypeKey(this.replaceValues(object, options));
        }
        return object;
    }
    static replaceValues(object, options) {
        const keys = Object.keys(object);
        if (options?.sortKeys)
            keys.sort();
        const response = {};
        for (const key of keys) {
            if (options?.ignoreProperties) {
                if (options.ignoreProperties.includes(key))
                    continue;
            }
            response[key] = this.replace(object[key], { sortKeys: options?.sortKeys });
        }
        return response;
    }
    // Data with its own "__type" key is sent as entries, so it parses back to the same plain
    // data and is never revived as a type.
    static escapeTypeKey(object) {
        if (!Object.prototype.hasOwnProperty.call(object, '__type'))
            return object;
        return {
            __type: Types.object,
            value: Object.entries(object).filter(([, value]) => value !== undefined),
        };
    }
    static typeReplacer(_, value, options) {
        if (value === null || value === undefined)
            return value;
        if (value === true || value === false)
            return value;
        if (Number.isNaN(value)) {
            return { __type: Types.NaN };
        }
        if (value === Number.POSITIVE_INFINITY) {
            return { __type: Types.Infinity };
        }
        if (value === Number.NEGATIVE_INFINITY) {
            return { __type: Types.NegativeInfinity };
        }
        const type = typeof value;
        if (type === Types.boolean || type === Types.string || type === Types.number)
            return value;
        if (type === Types.bigint || value instanceof BigInt) {
            return { __type: Types.bigint, value: value.toString() };
        }
        if (value instanceof URL) {
            return { __type: Types.URL, value: value.toString() };
        }
        if (value instanceof Date) {
            return {
                __type: Types.DateIso,
                value: Number.isNaN(value.getTime()) ? null : value.toISOString(),
            };
        }
        if (value instanceof RegExp) {
            return { __type: Types.RegExp, value: [value.source, value.flags] };
        }
        if (value instanceof Error || Object.prototype.toString.call(value) === '[object Error]') {
            const { name, message, stack, ...data } = value;
            if (Object.prototype.hasOwnProperty.call(value, 'cause') && value.cause !== value)
                data.cause = value.cause;
            const extras = this.replaceValues(data, options);
            return {
                __type: Types.Error,
                value: this.escapeTypeKey({ name, message, stack, ...extras }),
            };
        }
        if (value instanceof Map) {
            return {
                __type: Types.Map,
                value: [...value.entries()].map(x => this.replace(x, options)),
            };
        }
        if (value instanceof Set) {
            return { __type: Types.Set, value: this.replace([...value], options) };
        }
        if (this.isNodejs) {
            if (value instanceof Buffer || Buffer.isBuffer(value)) {
                return { __type: Types.Buffer64, value: value.toString('base64') };
            }
        }
        else {
            // @ts-ignore
            if (value instanceof DOMRect) {
                return value.toJSON();
            }
            // @ts-ignore
            if (value instanceof CSSStyleDeclaration) {
                const isNumber = /^\d+$/;
                const result = {};
                for (const key of Object.keys(value)) {
                    if (isNumber.test(key))
                        continue;
                    result[key] = value[key];
                }
                return result;
            }
        }
        if (ArrayBuffer.isView(value)) {
            const buffer = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
            return {
                __type: Types.ArrayBuffer64,
                value: this.Uint8ArrayToBase64String(buffer),
                arrayType: value[Symbol.toStringTag],
            };
        }
        if (value instanceof ArrayBuffer) {
            const buffer = new Uint8Array(value);
            return {
                __type: Types.ArrayBuffer64,
                value: this.Uint8ArrayToBase64String(buffer),
            };
        }
        if (type === 'object' && typeof value.toJSON === 'function') {
            const json = value.toJSON();
            return json === value ? value : this.replace(json, options);
        }
        return value;
    }
    static Uint8ArrayToBase64String(value) {
        const str = Array.from(value)
            .map(byte => String.fromCharCode(byte))
            .join('');
        // base64 is only here for backwards compatability, this migth be removed
        // in the future. Also 'binary' is needed to support communication between
        // chrome and nodejs: https://stackoverflow.com/questions/23097928/node-js-throws-btoa-is-not-defined-error
        if (this.isNodejs) {
            return Buffer.from(str, 'binary').toString('base64');
        }
        return globalThis.btoa(str);
    }
    static base64StringToUint8Array(value) {
        const str = this.isNodejs
            ? Buffer.from(value, 'base64').toString('binary')
            : globalThis.atob(value);
        const uint8Array = new Uint8Array(new ArrayBuffer(str.length));
        for (let i = 0; i < str.length; i++) {
            uint8Array[i] = str.charCodeAt(i);
        }
        return uint8Array;
    }
    static reviver(stackMarker, _key, entry) {
        const revived = this.reviveEntry(stackMarker, entry);
        if (revived === entry && entry?.__type && typeof entry === Types.object) {
            this.unrevivedEntries ??= new WeakSet();
            this.unrevivedEntries.add(entry);
        }
        return revived;
    }
    static reviveEntry(stackMarker, entry) {
        if (!entry || !entry.__type)
            return entry;
        const { value, __type: type } = entry;
        if (type === Types.number || type === Types.string || type === Types.boolean)
            return value;
        if (type === Types.object) {
            // the entries stringify writes; anything else stays as data
            if (!Array.isArray(value) || !value.every(x => Array.isArray(x)))
                return entry;
            return Object.fromEntries(value);
        }
        if (type === Types.bigint)
            return BigInt(value);
        if (type === Types.URL)
            return new URL(value);
        if (type === Types.NaN)
            return Number.NaN;
        if (type === Types.Infinity)
            return Number.POSITIVE_INFINITY;
        if (type === Types.NegativeInfinity)
            return Number.NEGATIVE_INFINITY;
        if (type === Types.Undefined)
            return undefined;
        if (type === Types.DateIso)
            return new Date(value === null ? NaN : value);
        if (type === Types.Buffer64 || type === Types.ArrayBuffer64) {
            const buffer = this.base64StringToUint8Array(value);
            if (!entry.arrayType) {
                if (type === Types.ArrayBuffer64)
                    return buffer.buffer;
                if (this.isNodejs)
                    return Buffer.from(buffer);
                // Chrome doesnt have buffer type in this case just dont parse it
                // and leave as is. If needed you can still manually handle this
                // case but its impossible for use here to know exactly what the goal is.
                return entry;
            }
            // only typed array and DataView constructors; any other name stays as data
            const arrayTypes = [
                'Int8Array',
                'Uint8Array',
                'Uint8ClampedArray',
                'Int16Array',
                'Uint16Array',
                'Int32Array',
                'Uint32Array',
                'Float16Array',
                'Float32Array',
                'Float64Array',
                'BigInt64Array',
                'BigUint64Array',
                'DataView',
            ];
            const ArrayType = arrayTypes.includes(entry.arrayType) && globalThis[entry.arrayType];
            if (!ArrayType)
                return entry;
            return new ArrayType(buffer.buffer);
        }
        if (type === Types.RegExp)
            return new RegExp(value[0], value[1]);
        if (type === Types.Map) {
            return new Map(value);
        }
        if (type === Types.Set) {
            return new Set(value);
        }
        if (type === Types.Error) {
            // JSON.parse and revive have already revived the error's fields
            const { name, message, stack, ...extras } = value;
            // errorTypes is undefined when this class runs inside a page (it is injected as source)
            let Constructor = this.errorTypes?.get(name);
            if (!Constructor) {
                // only built-in errors are looked up by name; any other name revives as an Error
                const builtInErrors = [
                    'Error',
                    'EvalError',
                    'RangeError',
                    'ReferenceError',
                    'SyntaxError',
                    'TypeError',
                    'URIError',
                ];
                const globalScope = this.isNodejs ? global : globalThis;
                Constructor = builtInErrors.includes(name) ? globalScope[name] : Error;
            }
            const startStack = new Error('').stack?.slice(8) ?? ''; // "Error: \n" is 8 chars
            const e = new Constructor();
            e.message = message;
            e.name = name;
            Object.assign(e, extras);
            if (stack) {
                e.stack = `${stack}\n${`------${stackMarker}`.padEnd(50, '-')}\n${startStack}`;
            }
            return e;
        }
        return entry;
    }
}
TypeSerializer.errorTypes = new Map();
TypeSerializer.isNodejs = 
// biome-ignore format: the @ts-ignore must stay on the line before the expression
// @ts-ignore
typeof process !== 'undefined' && ('release' in process) && process.release?.name === 'node';
exports.default = TypeSerializer;
function registerSerializableErrorType(errorConstructor) {
    TypeSerializer.errorTypes.set(errorConstructor.name, errorConstructor);
}
exports.stringifiedTypeSerializerClass = `const Types = ${JSON.stringify(Types)};\n${TypeSerializer.toString()}`;
// Here to check if we correctly implement interface
const _internal = TypeSerializer;
//# sourceMappingURL=TypeSerializer.js.map