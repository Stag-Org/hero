"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.main = main;
function main({ args, utils: { replaceGetter, ReflectCached, ObjectCached }, }) {
    const screenPrototype = ObjectCached.getPrototypeOf(window.screen);
    const getHeight = ObjectCached.getOwnPropertyDescriptor(screenPrototype, 'height').get;
    const getWidth = ObjectCached.getOwnPropertyDescriptor(screenPrototype, 'width').get;
    const replaceScreenGetter = (key, value) => {
        replaceGetter(window.screen, key, (target, thisArg, argArray) => {
            const result = ReflectCached.apply(target, thisArg, argArray);
            if (!ReflectCached.apply(getHeight, thisArg, []))
                return result;
            return value(thisArg);
        });
    };
    replaceScreenGetter('availHeight', screen => ReflectCached.apply(getHeight, screen, []) - (args.unAvailHeight ?? 0));
    replaceScreenGetter('availWidth', screen => ReflectCached.apply(getWidth, screen, []) - (args.unAvailWidth ?? 0));
    for (const key of ['availTop', 'availLeft']) {
        const value = args[key];
        if (value && key in window.screen) {
            replaceScreenGetter(key, () => value);
        }
    }
    const colorDepth = args.colorDepth;
    if (colorDepth) {
        replaceScreenGetter('colorDepth', () => colorDepth);
        replaceScreenGetter('pixelDepth', () => colorDepth);
    }
}
