"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.main = main;
exports.replaceFunction = replaceFunction;
function main({ hiddenKey: givenHiddenKey }) {
    const hiddenKey = typeof givenHiddenKey === 'string' && givenHiddenKey ? givenHiddenKey : {};
    const sharedStorage = { ready: false };
    if (getSharedStorage()?.ready) {
        return;
    }
    replaceFunction(Function.prototype, 'toString', (target, thisArg, argArray) => {
        if (argArray[0] === hiddenKey)
            return sharedStorage;
        const originalFn = toOriginalFn.get(thisArg);
        if (typeof originalFn === 'string')
            return originalFn;
        return ReflectCached.apply(target, originalFn ?? thisArg, argArray);
    });
    trackProxyInstances();
    function getSharedStorage() {
        try {
            return Function.prototype.toString(hiddenKey);
        }
        catch {
            return undefined;
        }
    }
    return {
        replaceFunction,
        replaceGetter,
        replaceSetter,
        ReflectCached,
        ObjectCached,
        proxyToTarget,
        toOriginalFn,
        addDescriptorAfterProperty,
        buildDescriptor,
        PathToInstanceTracker,
        getObjectAtPath,
        overriddenFns,
        nativeToStringFunctionString,
        getParentAndProperty,
        getDescriptorInHierarchy,
        invocationReturnOrThrow,
        OtherInvocationsTracker,
        reorderNonConfigurableDescriptors,
        reorderDescriptor,
        getSharedStorage,
        toPropertyKey,
    };
}
const ReflectCached = {
    construct: Reflect.construct.bind(Reflect),
    get: Reflect.get.bind(Reflect),
    set: Reflect.set.bind(Reflect),
    apply: Reflect.apply.bind(Reflect),
    setPrototypeOf: Reflect.setPrototypeOf.bind(Reflect),
    ownKeys: Reflect.ownKeys.bind(Reflect),
    getOwnPropertyDescriptor: Reflect.getOwnPropertyDescriptor.bind(Reflect),
};
const ErrorCached = Error;
const DOMExceptionCached = typeof DOMException === 'undefined' ? undefined : DOMException;
const globalThisCached = globalThis;
const ObjectCached = {
    setPrototypeOf: Object.setPrototypeOf.bind(Object),
    getPrototypeOf: Object.getPrototypeOf.bind(Object),
    defineProperty: Object.defineProperty.bind(Object),
    defineProperties: Object.defineProperties.bind(Object),
    create: Object.create.bind(Object),
    entries: Object.entries.bind(Object),
    values: Object.values.bind(Object),
    keys: Object.keys.bind(Object),
    getOwnPropertyDescriptors: Object.getOwnPropertyDescriptors.bind(Object),
    getOwnPropertyDescriptor: Object.getOwnPropertyDescriptor.bind(Object),
    getOwnPropertyNames: Object.getOwnPropertyNames.bind(Object),
    hasOwn: Object.hasOwn.bind(Object),
    seal: Object.seal.bind(Object),
    freeze: Object.freeze.bind(Object),
};
const toOriginalFn = new Map();
function internalModifyDescriptor(obj, key, newFunction, opts) {
    const descriptorInHierarch = getDescriptorInHierarchy(obj, key);
    if (!descriptorInHierarch)
        throw new Error('prototype descriptor not found');
    const { descriptor, descriptorOwner } = descriptorInHierarch;
    const target = descriptor[opts.descriptorKey];
    const newDescriptor = {
        ...descriptor,
        [opts.descriptorKey](...argArray) {
            if (opts.descriptorKey === 'value' && this !== globalThisCached) {
                const expectedFnProto = ObjectCached.getPrototypeOf(target);
                let receivedFnProto = expectedFnProto;
                try {
                    if (typeof this[key] === 'function') {
                        receivedFnProto = ObjectCached.getPrototypeOf(this[key]);
                    }
                }
                catch { }
                if (expectedFnProto !== receivedFnProto) {
                    return ReflectCached.apply(this[key], this, argArray);
                }
            }
            if (opts?.onlyForInstance && this !== obj) {
                return ReflectCached.apply(target, this, argArray);
            }
            return newFunction(target, this, argArray);
        },
    };
    const originalValueDescriptors = ObjectCached.getOwnPropertyDescriptors(ObjectCached.getOwnPropertyDescriptor(descriptor, opts.descriptorKey).value);
    ObjectCached.defineProperties(newDescriptor[opts.descriptorKey], originalValueDescriptors);
    ObjectCached.defineProperty(descriptorOwner, key, newDescriptor);
    toOriginalFn.set(newDescriptor[opts.descriptorKey], toOriginalFn.get(target) ?? target);
    return newDescriptor;
}
function createPolyfillFunction(path, kind, impl) {
    const parts = path.split('.');
    const name = parts[parts.length - 1] ?? '';
    if (kind === 'get') {
        return ObjectCached.getOwnPropertyDescriptor({
            get [name]() {
                return impl(this, []);
            },
        }, name).get;
    }
    if (kind === 'set') {
        return ObjectCached.getOwnPropertyDescriptor({
            set [name](value) {
                impl(this, [value]);
            },
        }, name).set;
    }
    return {
        [name](...argArray) {
            return impl(this, argArray);
        },
    }[name];
}
function replaceFunction(obj, key, newFunction, opts = {}) {
    return internalModifyDescriptor(obj, key, newFunction, { ...opts, descriptorKey: 'value' });
}
function replaceGetter(obj, key, newFunction, opts = {}) {
    return internalModifyDescriptor(obj, key, newFunction, { ...opts, descriptorKey: 'get' });
}
function replaceSetter(obj, key, newFunction, opts = {}) {
    return internalModifyDescriptor(obj, key, newFunction, { ...opts, descriptorKey: 'set' });
}
let nativeToStringFunctionString = `${Function.toString}`;
const overriddenFns = new Map();
const proxyToTarget = new WeakMap();
const proxyThisTracker = new Map([['External', undefined]]);
function getPrototypeSafe(obj) {
    try {
        return ObjectCached.getPrototypeOf(obj);
    }
    catch {
        return undefined;
    }
}
function runAndInjectProxyInStack(target, thisArg, argArray, proxy) {
    const name = overriddenFns.has(proxy) || overriddenFns.has(getPrototypeSafe(proxy))
        ? `Internal-${Math.random()}`
        : 'External';
    if (name.includes('Internal')) {
        if (typeof proxy === 'object' || typeof proxy === 'symbol') {
            proxyThisTracker.set(name, new WeakRef(proxy));
        }
        else {
            proxyThisTracker.set(name, proxy);
        }
    }
    const wrapper = {
        [name]() {
            return ReflectCached.apply(target, thisArg, argArray);
        },
    };
    return wrapper[name]();
}
function trackProxyInstances() {
    if (typeof self === 'undefined')
        return;
    const descriptor = ObjectCached.getOwnPropertyDescriptor(self, 'Proxy');
    if (!descriptor)
        return;
    const OriginalProxy = Proxy;
    const ProxyReplacement = new OriginalProxy(OriginalProxy, {
        construct(target, argArray, newTarget) {
            const result = ReflectCached.construct(target, argArray, newTarget === ProxyReplacement ? target : newTarget);
            const proxied = argArray[0];
            if (proxied && typeof proxied === 'object')
                proxyToTarget.set(result, proxied);
            return result;
        },
    });
    ObjectCached.defineProperty(self, 'Proxy', { ...descriptor, value: ProxyReplacement });
    toOriginalFn.set(ProxyReplacement, OriginalProxy);
}
function proxyConstructor(owner, key, overrideFn) {
    const descriptor = ObjectCached.getOwnPropertyDescriptor(owner, key);
    if (!descriptor)
        throw new Error(`Descriptor with key ${String(key)} not found`);
    const toString = descriptor.value.toString();
    descriptor.value = new Proxy(descriptor.value, {
        construct(target, argArray, newTarget) {
            return overrideFn(target, argArray, newTarget);
        },
    });
    overriddenFns.set(descriptor.value, toString);
    ObjectCached.defineProperty(owner, key, descriptor);
}
const setProtoTracker = new WeakSet();
function internalCreateFnProxy(opts) {
    function apply(target, thisArg, argArray) {
        if (opts.inner?.apply) {
            return opts.inner.apply(target, thisArg, argArray);
        }
        return ReflectCached.apply(target, thisArg, argArray);
    }
    function setPrototypeOf(target, newPrototype) {
        let protoTarget = newPrototype;
        let newPrototypeProto;
        try {
            newPrototypeProto = ObjectCached.getPrototypeOf(newPrototype);
        }
        catch { }
        if (newPrototype === proxy || newPrototypeProto === proxy) {
            protoTarget = target;
        }
        const temp = { stack: 'stack' };
        ErrorCached.captureStackTrace(temp);
        const stack = temp.stack.split('\n');
        const isFromReflect = stack[1]?.includes('Reflect.setPrototypeOf');
        try {
            const caller = isFromReflect ? ReflectCached : ObjectCached;
            return caller.setPrototypeOf(target, protoTarget);
        }
        catch (error) {
            setProtoTracker.add(error);
            throw error;
        }
    }
    function get(target, p, receiver) {
        if (p === Symbol.hasInstance && receiver === proxy) {
            return target[Symbol.hasInstance].bind(target);
        }
        if (opts.inner?.get) {
            return opts.inner.get(target, p, receiver);
        }
        const value = opts.inner?.get
            ? opts.inner.get(target, p, receiver)
            : ReflectCached.get(target, p, receiver);
        if (typeof value === 'function') {
            return internalCreateFnProxy({
                target: value,
                inner: {
                    fixThisArg: opts.inner?.fixThisArg,
                    apply: (fnTarget, fnThisArg, fnArgArray) => {
                        if (opts.inner?.fixThisArg && fnThisArg === receiver) {
                            return runAndInjectProxyInStack(fnTarget, target, fnArgArray, proxy);
                        }
                        return runAndInjectProxyInStack(fnTarget, fnThisArg, fnArgArray, proxy);
                    },
                },
            });
        }
        return value;
    }
    function set(target, p, value, receiver) {
        if (p === '__proto__') {
            let protoTarget = value;
            if (protoTarget === proxy || protoTarget?.__proto__ === proxy) {
                protoTarget = target;
            }
            return (target.__proto__ = protoTarget);
        }
        const result = opts.inner?.set
            ? opts.inner.set(target, p, value, receiver)
            : ReflectCached.set(target, p, value, receiver);
        return result;
    }
    const proxy = new Proxy(opts.target, {
        apply: opts.custom?.apply ?? apply,
        setPrototypeOf: opts.custom?.setPrototypeOf ?? setPrototypeOf,
        get: opts.custom?.get ?? get,
        set: opts.custom?.set ?? set,
    });
    if (proxy instanceof Function) {
        const toString = overriddenFns.get(opts.target) ?? opts.target.toString();
        overriddenFns.set(proxy, toString);
        toOriginalFn.set(proxy, toString);
    }
    return proxy;
}
function proxyFunction(thisObject, functionName, overrideFn, opts) {
    const descriptorInHierarchy = getDescriptorInHierarchy(thisObject, functionName);
    if (!descriptorInHierarchy) {
        throw new Error(`Could not find descriptor for function: ${String(functionName)}`);
    }
    const { descriptorOwner, descriptor } = descriptorInHierarchy;
    descriptorOwner[functionName] = internalCreateFnProxy({
        target: descriptorOwner[functionName],
        descriptor,
        inner: {
            apply: (target, thisArg, argArray) => {
                const shouldOverride = !opts?.overrideOnlyForInstance || thisArg === thisObject;
                if (shouldOverride) {
                    return overrideFn(target, thisArg, argArray);
                }
                return ReflectCached.apply(target, thisArg, argArray);
            },
            fixThisArg: opts?.fixThisArg,
        },
    });
    return thisObject[functionName];
}
function proxyGetter(thisObject, propertyName, overrideFn, opts) {
    const descriptorInHierarchy = getDescriptorInHierarchy(thisObject, propertyName);
    if (!descriptorInHierarchy) {
        throw new Error(`Could not find descriptor for getter: ${String(propertyName)}`);
    }
    const { descriptorOwner, descriptor } = descriptorInHierarchy;
    if (!descriptor.get) {
        throw new Error('Trying to apply a proxy getter on something that doesnt have a getter');
    }
    descriptor.get = internalCreateFnProxy({
        target: descriptor.get,
        descriptor,
        inner: {
            apply: (target, thisArg, argArray) => {
                const shouldOverride = !opts?.overrideOnlyForInstance || thisArg === thisObject;
                if (shouldOverride) {
                    return overrideFn(target, thisArg, argArray);
                }
                return ReflectCached.apply(target, thisArg, argArray);
            },
        },
    });
    ObjectCached.defineProperty(descriptorOwner, propertyName, descriptor);
    return descriptor.get;
}
function proxySetter(thisObject, propertyName, overrideFn, opts) {
    const descriptorInHierarchy = getDescriptorInHierarchy(thisObject, propertyName);
    if (!descriptorInHierarchy) {
        throw new Error(`Could not find descriptor for setter: ${String(propertyName)}`);
    }
    const { descriptorOwner, descriptor } = descriptorInHierarchy;
    if (!descriptor.set) {
        throw new Error('Trying to apply a proxy setter on something that doesnt have a setter');
    }
    descriptor.set = internalCreateFnProxy({
        target: descriptor.set,
        descriptor,
        inner: {
            apply: (target, thisArg, argArray) => {
                const shouldOverride = !opts?.overrideOnlyForInstance || thisArg === thisObject;
                if (shouldOverride) {
                    return overrideFn(target, thisArg, argArray);
                }
                return ReflectCached.apply(target, thisArg, argArray);
            },
        },
    });
    ObjectCached.defineProperty(descriptorOwner, propertyName, descriptor);
    return descriptor.set;
}
function getDescriptorInHierarchy(obj, prop) {
    let proto = obj;
    do {
        if (!proto)
            return null;
        const descriptor = ObjectCached.getOwnPropertyDescriptor(proto, prop);
        if (descriptor) {
            return {
                descriptorOwner: proto,
                descriptor,
            };
        }
        proto = ObjectCached.getPrototypeOf(proto);
    } while (proto);
    return null;
}
function addDescriptorAfterProperty(path, prevProperty, propertyName, descriptor) {
    const owner = getObjectAtPath(path);
    if (!owner) {
        console.log(`ERROR: Parent for property descriptor not found: ${path} -> ${propertyName}`);
        return;
    }
    if (propertyName.startsWith('Symbol(')) {
        const symbol = toPropertyKey(propertyName);
        if (typeof symbol === 'symbol' && !ObjectCached.getOwnPropertyDescriptor(owner, symbol)) {
            ObjectCached.defineProperty(owner, symbol, descriptor);
        }
        return;
    }
    const descriptors = ObjectCached.getOwnPropertyDescriptors(owner);
    if (descriptors[propertyName]) {
        return;
    }
    const inHierarchy = getDescriptorInHierarchy(owner, propertyName);
    if (inHierarchy && descriptor.value) {
        if (inHierarchy.descriptor.get) {
            replaceGetter(owner, propertyName, () => descriptor.value, { onlyForInstance: true });
        }
        else {
            throw new Error("Can't override descriptor that doesnt have a getter");
        }
        return;
    }
    if (owner === self) {
        ObjectCached.defineProperty(owner, propertyName, descriptor);
        return reorderNonConfigurableDescriptors(path, propertyName, prevProperty, propertyName);
    }
    const isFirst = isFirstPosition(prevProperty);
    if (isFirst || !ObjectCached.hasOwn(descriptors, prevProperty)) {
        ObjectCached.defineProperty(owner, propertyName, descriptor);
        if (!isFirst)
            return;
    }
    let hasPassedProperty = isFirst;
    for (const [key, existingDescriptor] of ObjectCached.entries(descriptors)) {
        if (hasPassedProperty) {
            delete owner[key];
            ObjectCached.defineProperty(owner, key, existingDescriptor);
        }
        if (key === prevProperty) {
            ObjectCached.defineProperty(owner, propertyName, descriptor);
            hasPassedProperty = true;
        }
    }
}
function isFirstPosition(prevProperty) {
    return !prevProperty || prevProperty.startsWith('_$');
}
const reordersByObject = new WeakMap();
let hasReplacedKeyListings = false;
function replaceKeyListings() {
    if (hasReplacedKeyListings)
        return;
    hasReplacedKeyListings = true;
    replaceFunction(Object, 'getOwnPropertyDescriptors', (target, thisArg, argArray) => {
        const descriptors = ReflectCached.apply(target, thisArg, argArray);
        if (!reordersByObject.has(argArray[0]))
            return descriptors;
        const finalDescriptors = {};
        for (const key of applyReorders(argArray[0], ObjectCached.keys(descriptors))) {
            finalDescriptors[key] = descriptors[key];
        }
        for (const key of ReflectCached.ownKeys(descriptors)) {
            if (typeof key === 'symbol')
                finalDescriptors[key] = descriptors[key];
        }
        return finalDescriptors;
    });
    for (const name of ['getOwnPropertyNames', 'keys']) {
        replaceFunction(Object, name, (target, thisArg, argArray) => {
            const keys = ReflectCached.apply(target, thisArg, argArray);
            return applyReorders(argArray[0], keys);
        });
    }
}
function applyReorders(object, keys) {
    const reorders = reordersByObject.get(object);
    if (!reorders)
        return keys;
    const names = ObjectCached.getOwnPropertyNames(object);
    for (const { propertyName, prevProperty, throughProperty } of reorders) {
        adjustKeyOrder(names, propertyName, prevProperty, throughProperty);
    }
    const isListed = ObjectCached.create(null);
    for (const key of keys)
        isListed[key] = true;
    const ordered = [];
    for (const name of names) {
        if (isListed[name])
            ordered[ordered.length] = name;
    }
    return ordered;
}
function reorderNonConfigurableDescriptors(objectPath, propertyName, prevProperty, throughProperty) {
    replaceKeyListings();
    const objectAtPath = getObjectAtPath(objectPath);
    if (!reordersByObject.has(objectAtPath))
        reordersByObject.set(objectAtPath, []);
    const reorders = reordersByObject.get(objectAtPath);
    reorders.push({ prevProperty, propertyName, throughProperty });
}
function reorderDescriptor(path, propertyName, prevProperty, throughProperty) {
    const owner = getObjectAtPath(path);
    const descriptor = ObjectCached.getOwnPropertyDescriptor(owner, propertyName);
    if (!descriptor) {
        console.log(`Can't redefine a non-existent property descriptor: ${path} -> ${propertyName}`);
        return;
    }
    const prevDescriptor = ObjectCached.getOwnPropertyDescriptor(owner, prevProperty);
    if (!prevDescriptor) {
        console.log(`Can't redefine a non-existent prev property descriptor: ${path} -> ${propertyName}, prev =${prevProperty}`);
        return;
    }
    const descriptors = ObjectCached.getOwnPropertyDescriptors(owner);
    const keys = ObjectCached.getOwnPropertyNames(owner);
    adjustKeyOrder(keys, propertyName, prevProperty, throughProperty);
    for (const key of keys) {
        const keyDescriptor = descriptors[key];
        delete owner[key];
        ObjectCached.defineProperty(owner, key, keyDescriptor);
    }
}
function adjustKeyOrder(keys, propertyName, prevProperty, throughProperty) {
    const currentIndex = keys.indexOf(propertyName);
    const throughIndex = keys.indexOf(throughProperty);
    const isFirst = isFirstPosition(prevProperty);
    if (currentIndex === -1 || throughIndex < currentIndex)
        return;
    if (!isFirst && !keys.includes(prevProperty))
        return;
    const props = keys.splice(currentIndex, throughIndex - currentIndex + 1);
    keys.splice(isFirst ? 0 : keys.indexOf(prevProperty) + 1, 0, ...props);
}
const nativeErrorRegex = new RegExp(/^(\w+):\s/);
const globalSymbols = {};
for (const symbol of ReflectCached.ownKeys(Symbol)) {
    if (typeof Symbol[symbol] === 'symbol') {
        globalSymbols[`${String(Symbol[symbol])}`] = Symbol[symbol];
    }
}
function toPropertyKey(name) {
    return name.startsWith('Symbol(') ? (globalSymbols[name] ?? name) : name;
}
function createError(message, type) {
    if (!type) {
        const match = nativeErrorRegex.exec(message);
        if (match?.length) {
            message = message.replace(`${match[1]}: `, '');
            const name = match[1];
            try {
                type = self[name];
            }
            catch (err) {
            }
            if (!type && DOMExceptionCached && name.endsWith('Error')) {
                return new DOMExceptionCached(message, name);
            }
        }
    }
    if (!type)
        type = Error;
    const errType = new type(message);
    return errType;
}
function newObjectConstructor(newProps, path, invocation, isAsync) {
    return function () {
        if (newProps._$constructorException) {
            throw createError(newProps._$constructorException);
        }
        if (!new.target &&
            invocation &&
            !newProps['_$$value()'] &&
            !ObjectCached.values(newProps).some(x => x['_$$value()'])) {
            if (typeof invocation === 'function')
                return invocation(...arguments);
            return invocationReturnOrThrow(invocation, isAsync);
        }
        const props = ObjectCached.entries(newProps);
        const obj = {};
        if (!newProps._$protos)
            throw new Error('newProps._$protos undefined');
        ObjectCached.setPrototypeOf(obj, prototypesByPath[newProps._$protos[0]] ?? getObjectAtPath(newProps._$protos[0]));
        for (const [prop, value] of props) {
            if (prop.startsWith('_$'))
                continue;
            let propName = prop;
            if (propName.startsWith('Symbol(')) {
                propName = Symbol.for(propName.match(/Symbol\((.+)\)/)[1]);
            }
            ObjectCached.defineProperty(obj, propName, buildDescriptor(value, `${path}.${prop}`));
        }
        return obj;
    };
}
const prototypesByPath = {};
function buildDescriptor(entry, path) {
    const attrs = {};
    const flags = entry._$flags || '';
    if (flags.includes('c'))
        attrs.configurable = true;
    if (flags.includes('w'))
        attrs.writable = true;
    if (flags.includes('e'))
        attrs.enumerable = true;
    let accessorValue;
    if (entry._$get) {
        attrs.get = createPolyfillFunction(path, 'get', () => {
            if (entry._$accessException)
                throw createError(entry._$accessException);
            if (accessorValue !== undefined)
                return accessorValue;
            if (entry._$value !== undefined)
                return entry._$value;
            if (entry['_$$value()'])
                return entry['_$$value()']();
        });
        overriddenFns.set(attrs.get, entry._$get);
        toOriginalFn.set(attrs.get, entry._$get);
    }
    else if (entry['_$$value()']) {
        attrs.value = entry['_$$value()']();
    }
    else if (entry._$value !== undefined) {
        attrs.value = entry._$value;
    }
    if (entry._$set) {
        attrs.set = createPolyfillFunction(path, 'set', () => undefined);
        overriddenFns.set(attrs.set, entry._$set);
        toOriginalFn.set(attrs.set, entry._$set);
    }
    let prototypeDescriptor;
    if (entry.prototype) {
        prototypeDescriptor = buildDescriptor(entry.prototype, `${path}.prototype`);
        if (!entry.prototype._$flags || !entry.prototype._$flags.includes('w')) {
            prototypeDescriptor.writable = false;
        }
        if (entry._$function) {
            overriddenFns.set(prototypeDescriptor.value.constructor, entry._$function);
            toOriginalFn.set(attrs.set, entry._$set);
        }
        prototypesByPath[`${path}.prototype`] = prototypeDescriptor.value;
    }
    if (entry._$function) {
        const newProps = entry['new()'];
        if (newProps) {
            attrs.value = newObjectConstructor(newProps, path, entry._$invocation, entry._$isAsync);
        }
        else {
            ObjectCached.keys(entry)
                .filter((key) => key.startsWith('_$otherInvocation'))
                .filter(key => !key.includes('new()'))
                .forEach(key => OtherInvocationsTracker.addOtherInvocation(path, key, entry[key]));
            attrs.value = createPolyfillFunction(path, 'value', thisArg => {
                const invocation = OtherInvocationsTracker.getOtherInvocation(path, thisArg)?.invocation ??
                    entry._$invocation;
                return invocationReturnOrThrow(invocation, entry._$isAsync);
            });
        }
        if (entry._$invocation !== undefined) {
            ObjectCached.setPrototypeOf(attrs.value, Function.prototype);
            delete attrs.value.prototype;
            delete attrs.value.constructor;
        }
        if (prototypeDescriptor && newProps) {
            ObjectCached.defineProperty(prototypeDescriptor.value, 'constructor', {
                value: attrs.value,
                writable: true,
                enumerable: false,
                configurable: true,
            });
        }
        overriddenFns.set(attrs.value, entry._$function);
        toOriginalFn.set(attrs.value, entry._$function);
    }
    if (typeof entry === 'object') {
        const props = ObjectCached.entries(entry).filter(([prop]) => !prop.startsWith('_$'));
        if (!attrs.value && (props.length || entry._$protos)) {
            attrs.value = {};
        }
        if (entry._$protos) {
            const proto = prototypesByPath[entry._$protos[0]] ?? getObjectAtPath(entry._$protos[0]);
            attrs.value = ObjectCached.setPrototypeOf(attrs.value, proto);
        }
        for (const [prop, value] of props) {
            if (prop.startsWith('_$') || prop === 'new()')
                continue;
            if (prop === 'arguments' || prop === 'caller')
                continue;
            let propName = prop;
            if (propName.startsWith('Symbol(')) {
                propName = globalSymbols[prop] ?? Symbol.for(prop.slice('Symbol('.length, -1));
            }
            let descriptor;
            if (propName === 'prototype') {
                descriptor = prototypeDescriptor;
            }
            else {
                descriptor = buildDescriptor(value, `${path}.${prop}`);
            }
            ObjectCached.defineProperty(attrs.value, propName, descriptor);
        }
    }
    if (attrs.get) {
        accessorValue = attrs.value;
        delete attrs.value;
    }
    return attrs;
}
function getParentAndProperty(path) {
    const parts = breakdownPath(path, 1);
    if (!parts)
        return undefined;
    return { parent: parts.parent, property: pathPartToKey(parts.remainder[0]) };
}
function pathPartToKey(part) {
    return part.startsWith('Symbol.') ? toPropertyKey(`Symbol(${part})`) : part;
}
function breakdownPath(path, propsToLeave) {
    if (!path || path.startsWith('detached')) {
        return undefined;
    }
    const parts = path.split(/\.Symbol\(([\w.]+)\)|\.(\w+)/).filter(Boolean);
    let obj = self;
    while (parts.length > propsToLeave) {
        let next = parts.shift();
        if (next === undefined)
            throw new Error('Reached end of parts without finding obj');
        if (next === 'window')
            continue;
        next = pathPartToKey(next);
        obj = obj[next];
        if (!obj) {
            throw new Error(`Property not found -> ${path} at ${String(next)}`);
        }
    }
    return { parent: obj, remainder: parts };
}
function getObjectAtPath(path) {
    const parts = breakdownPath(path, 0);
    if (!parts)
        return undefined;
    return parts.parent;
}
function invocationToMaybeError(invocation) {
    if (typeof invocation !== 'string') {
        return;
    }
    const errorType = invocation.match(/(\w+Error): (.+)/);
    if (!errorType) {
        return;
    }
    if (errorType) {
        return createError(invocation);
    }
}
function invocationReturnOrThrow(invocation, isAsync) {
    const error = invocationToMaybeError(invocation);
    if (isAsync && error)
        return Promise.reject(error);
    if (isAsync)
        return Promise.resolve(decodeRecordedResult(invocation));
    if (error)
        throw error;
    return invocation;
}
function decodeRecordedResult(invocation) {
    if (typeof invocation !== 'string' || invocation.length < 2)
        return invocation;
    const first = invocation[0];
    const last = invocation[invocation.length - 1];
    const isArray = first === '[' && last === ']';
    const isObject = first === '{' && last === '}';
    if ((!isArray && !isObject) || invocation.startsWith('[object '))
        return invocation;
    let index = 0;
    const readValue = () => {
        const char = invocation[index];
        if (char === '[') {
            index += 1;
            const array = [];
            if (invocation[index] === ']') {
                index += 1;
                return array;
            }
            while (index < invocation.length) {
                array[array.length] = readValue();
                const next = invocation[index];
                index += 1;
                if (next !== ',')
                    break;
            }
            return array;
        }
        if (char === '{') {
            index += 1;
            const object = {};
            if (invocation[index] === '}') {
                index += 1;
                return object;
            }
            while (index < invocation.length) {
                let key = '';
                while (invocation[index] === ' ')
                    index += 1;
                while (index < invocation.length && invocation[index] !== ':') {
                    key += invocation[index];
                    index += 1;
                }
                index += 1;
                if (invocation[index] === ' ')
                    index += 1;
                object[key] = readValue();
                const next = invocation[index];
                index += 1;
                if (next !== ',')
                    break;
            }
            return object;
        }
        let text = '';
        while (index < invocation.length) {
            const c = invocation[index];
            if (c === ',' || c === ']' || c === '}')
                break;
            text += c;
            index += 1;
        }
        if (text === 'true')
            return true;
        if (text === 'false')
            return false;
        if (text === 'null')
            return null;
        if (text === 'undefined')
            return undefined;
        if (text !== '' && /^-?\d+(\.\d+)?(e[+-]?\d+)?$/.test(text))
            return +text;
        return text;
    };
    try {
        const value = readValue();
        if (index !== invocation.length)
            return invocation;
        return value;
    }
    catch {
        return invocation;
    }
}
class OtherInvocationsTracker {
    static addOtherInvocation(basePath, otherKey, otherInvocation) {
        const [invocationKey, ...otherParts] = otherKey.split('.');
        const otherPath = otherParts.slice(0, -1).join('.');
        PathToInstanceTracker.addPath(otherPath);
        this.basePaths.add(basePath);
        this.otherInvocations.set(this.key(basePath, otherPath), {
            invocation: otherInvocation,
            isAsync: invocationKey.includes('Async'),
        });
    }
    static getOtherInvocation(basePath, otherThis) {
        const otherPath = PathToInstanceTracker.getPath(otherThis);
        if (!otherPath) {
            return;
        }
        const info = this.otherInvocations.get(this.key(basePath, otherPath));
        if (!info)
            return;
        return {
            path: otherPath,
            invocation: info.invocation,
            isAsync: info.isAsync,
        };
    }
    static key(basePath, otherPath) {
        return `${basePath}....${otherPath}`;
    }
}
OtherInvocationsTracker.basePaths = new Set();
OtherInvocationsTracker.otherInvocations = new Map();
class PathToInstanceTracker {
    static addPath(path) {
        this.pathsToTrack.add(path);
    }
    static getPath(instance) {
        return this.instanceToPath.get(instance);
    }
    static updateAllReferences() {
        this.instanceToPath.clear();
        for (const path of this.pathsToTrack) {
            let instance;
            try {
                instance = this.getInstanceForPath(path);
            }
            catch {
            }
            if (instance !== undefined && instance !== null)
                this.instanceToPath.set(instance, path);
        }
    }
    static getInstanceForPath(path) {
        const result = getParentAndProperty(path);
        if (!result)
            throw new Error('no parent and property found');
        const { parent, property } = result;
        return parent[property];
    }
}
PathToInstanceTracker.pathsToTrack = new Set();
PathToInstanceTracker.instanceToPath = new Map();
