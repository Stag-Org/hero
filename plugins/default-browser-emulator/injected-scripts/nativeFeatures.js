"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.main = main;
function main({ args, utils: { ObjectCached } }) {
    for (const name of args.deleteGlobals ?? []) {
        if (name in self)
            delete self[name];
    }
    const navigatorPrototype = ObjectCached.getPrototypeOf(self.navigator);
    for (const name of args.deleteFromNavigator ?? []) {
        if (ObjectCached.hasOwn(navigatorPrototype, name))
            delete navigatorPrototype[name];
    }
}
