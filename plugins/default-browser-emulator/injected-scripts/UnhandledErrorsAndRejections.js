"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.main = main;
function main({ args, utils: { replaceFunction, ReflectCached, replaceGetter, replaceSetter }, }) {
    if (!args.preventDefaultUncaughtError && !args.preventDefaultUnhandledRejection)
        return;
    const preventedByHero = new WeakSet();
    const preventedByPage = new WeakSet();
    replaceFunction(Event.prototype, 'preventDefault', (target, thisArg, argArray) => {
        const result = ReflectCached.apply(target, thisArg, argArray);
        if (preventedByHero.has(thisArg))
            preventedByPage.add(thisArg);
        return result;
    });
    replaceGetter(Event.prototype, 'defaultPrevented', (target, thisArg, argArray) => {
        const result = ReflectCached.apply(target, thisArg, argArray);
        if (preventedByHero.has(thisArg))
            return preventedByPage.has(thisArg);
        return result;
    });
    replaceGetter(Event.prototype, 'returnValue', (target, thisArg, argArray) => {
        const result = ReflectCached.apply(target, thisArg, argArray);
        if (preventedByHero.has(thisArg))
            return !preventedByPage.has(thisArg);
        return result;
    });
    replaceSetter(Event.prototype, 'returnValue', (target, thisArg, argArray) => {
        const result = ReflectCached.apply(target, thisArg, argArray);
        if (preventedByHero.has(thisArg) && !argArray[0])
            preventedByPage.add(thisArg);
        return result;
    });
    if (args.preventDefaultUncaughtError) {
        self.addEventListener('error', preventDefault);
    }
    if (args.preventDefaultUnhandledRejection) {
        self.addEventListener('unhandledrejection', preventDefault);
    }
    function preventDefault(event) {
        if (!event.defaultPrevented) {
            event.preventDefault();
            preventedByHero.add(event);
        }
        if (!('console' in self)) {
            return;
        }
        const error = event instanceof ErrorEvent ? event.error : event.reason;
        self.console.error(`Default ${event.type} event prevented, error:`, error);
    }
}
