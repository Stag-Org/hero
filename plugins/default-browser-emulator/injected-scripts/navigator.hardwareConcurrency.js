"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.main = main;
function main({ args, utils: { replaceGetter, ReflectCached } }) {
    replaceGetter(self.navigator, 'hardwareConcurrency', (target, thisArg, argArray) => {
        ReflectCached.apply(target, thisArg, argArray);
        return args.concurrency;
    });
}
