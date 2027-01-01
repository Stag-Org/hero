"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.debounce = debounce;
exports.length = length;
exports.all = all;
exports.first = first;
exports.last = last;
function debounce(func, wait, maxWait) {
    let timeout;
    let burstStart;
    return function runLater(...args) {
        function later() {
            timeout = undefined;
            burstStart = undefined;
            void func(...args);
        }
        clearTimeout(timeout);
        const now = Date.now();
        burstStart ??= now;
        const delay = maxWait && maxWait > 0 ? Math.min(wait, maxWait - (now - burstStart)) : wait;
        timeout = setTimeout(later, Math.max(0, delay)).unref();
    };
}
function length(source) {
    return (async () => {
        let count = 0;
        for await (const _ of source)
            count++;
        return count;
    })();
}
function all(source) {
    return (async () => {
        const results = [];
        for await (const x of source)
            results.push(x);
        return results;
    })();
}
function first(source) {
    return (async () => {
        for await (const entry of source)
            return entry;
    })();
}
function last(source) {
    return (async () => {
        let item;
        for await (const entry of source)
            item = entry;
        return item;
    })();
}
//# sourceMappingURL=asyncUtils.js.map