"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.main = main;
function main({ args, utils: { replaceGetter, replaceFunction, ObjectCached, ReflectCached }, }) {
    const isWorker = 'WorkerGlobalScope' in self;
    if (args.userAgentString && isWorker) {
        replaceGetter(self.navigator, 'userAgent', () => args.userAgentString, {
            onlyForInstance: true,
        });
        replaceGetter(self.navigator, 'appVersion', () => args.userAgentString.replace('Mozilla/', ''), { onlyForInstance: true });
    }
    if (args.rtt !== undefined && args.rtt !== null && 'NetworkInformation' in self) {
        replaceGetter(self.NetworkInformation.prototype, 'rtt', (target, thisArg) => {
            ReflectCached.apply(target, thisArg, []);
            return args.rtt;
        });
    }
    const navigatorUAData = self.navigator.userAgentData;
    if (args.userAgentData &&
        navigatorUAData &&
        (args.replaceUserAgentData || navigatorUAData.platform !== args.userAgentData.platform)) {
        const data = args.userAgentData;
        const copy = (value) => Array.isArray(value) ? value.map(x => (typeof x === 'object' ? { ...x } : x)) : value;
        replaceGetter(navigatorUAData, 'brands', (target, thisArg) => {
            ReflectCached.apply(target, thisArg, []);
            return ObjectCached.freeze(copy(data.brands));
        });
        replaceGetter(navigatorUAData, 'mobile', (target, thisArg) => {
            ReflectCached.apply(target, thisArg, []);
            return data.mobile;
        });
        replaceGetter(navigatorUAData, 'platform', (target, thisArg) => {
            ReflectCached.apply(target, thisArg, []);
            return data.platform;
        });
        replaceFunction(navigatorUAData, 'toJSON', (target, thisArg, argArray) => {
            ReflectCached.apply(target, thisArg, argArray);
            return { brands: copy(data.brands), mobile: data.mobile, platform: data.platform };
        });
        replaceFunction(navigatorUAData, 'getHighEntropyValues', async (target, thisArg, argArray) => {
            const values = await ReflectCached.apply(target, thisArg, argArray);
            const result = {};
            for (const key of ObjectCached.keys(values)) {
                result[key] = key in data ? copy(data[key]) : values[key];
            }
            return result;
        });
    }
    if (args.pdfViewerEnabled &&
        'pdfViewerEnabled' in self.navigator &&
        self.navigator.pdfViewerEnabled !== args.pdfViewerEnabled) {
        replaceGetter(self.navigator, 'pdfViewerEnabled', (target, thisArg, argArray) => {
            ReflectCached.apply(target, thisArg, argArray);
            return args.pdfViewerEnabled;
        });
    }
    replaceGetter(self.navigator, 'platform', (target, thisArg, argArray) => {
        ReflectCached.apply(target, thisArg, argArray);
        return args.platform;
    });
}
