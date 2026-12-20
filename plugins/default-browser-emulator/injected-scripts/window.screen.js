"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.main = main;
function main({ args, utils: { replaceGetter, ReflectCached } }) {
    const replaceScreenGetter = (key, value) => {
        replaceGetter(window.screen, key, (target, thisArg, argArray) => {
            ReflectCached.apply(target, thisArg, argArray);
            return value();
        });
    };
    replaceScreenGetter('availHeight', () => window.screen.height - (args.unAvailHeight ?? 0));
    replaceScreenGetter('availWidth', () => window.screen.width - (args.unAvailWidth ?? 0));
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
