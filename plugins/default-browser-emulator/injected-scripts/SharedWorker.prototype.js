"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.main = main;
function main({ hiddenKey, utils: { ObjectCached, ReflectCached, toOriginalFn }, }) {
    if (typeof SharedWorker === 'undefined') {
        return;
    }
    const OriginalSharedWorker = SharedWorker;
    const originalSharedWorkerProperties = ObjectCached.getOwnPropertyDescriptors(SharedWorker);
    const wrappedUrls = new Map();
    const MapGet = Map.prototype.get;
    const MapSet = Map.prototype.set;
    const createObjectURL = URL.createObjectURL;
    const StringStartsWith = String.prototype.startsWith;
    ObjectCached.defineProperty(self, 'SharedWorker', {
        value: function SharedWorker(...argArray) {
            if (!new.target) {
                return ReflectCached.apply(OriginalSharedWorker, this, argArray);
            }
            let scriptURL;
            let isModule = false;
            try {
                const url = String(argArray[0]);
                if (ReflectCached.apply(StringStartsWith, url, ['blob:']))
                    scriptURL = url;
                const options = argArray[1];
                isModule = typeof options === 'object' && options !== null && options.type === 'module';
            }
            catch { }
            if (!scriptURL || isModule) {
                return ReflectCached.construct(OriginalSharedWorker, argArray, new.target);
            }
            let wrappedUrl = ReflectCached.apply(MapGet, wrappedUrls, [scriptURL]);
            if (!wrappedUrl) {
                const xhr = new XMLHttpRequest();
                try {
                    xhr.open('GET', scriptURL, false);
                    xhr.send();
                }
                catch {
                    return ReflectCached.construct(OriginalSharedWorker, argArray, new.target);
                }
                const copyUrl = ReflectCached.apply(createObjectURL, URL, [
                    new Blob([xhr.response], { type: 'text/javascript' }),
                ]);
                wrappedUrl = ReflectCached.apply(createObjectURL, URL, [
                    new Blob([createScript(copyUrl)], { type: 'text/javascript' }),
                ]);
                ReflectCached.apply(MapSet, wrappedUrls, [scriptURL, wrappedUrl]);
            }
            return ReflectCached.construct(OriginalSharedWorker, [wrappedUrl, ...argArray.slice(1)], new.target);
        },
    });
    ObjectCached.defineProperties(SharedWorker, originalSharedWorkerProperties);
    SharedWorker.prototype.constructor = SharedWorker;
    toOriginalFn.set(SharedWorker, OriginalSharedWorker);
    function createScript(copyUrl) {
        return `(() => {
  const events = [];
  const storeEvent = event => events.push(event);
  addEventListener('connect', storeEvent);
  const isReady = () => {
    try {
      return Function.prototype.toString('${hiddenKey}')?.ready === true;
    } catch {
      return false;
    }
  };
  const run = () => {
    removeEventListener('connect', storeEvent);
    importScripts(${JSON.stringify(copyUrl)});
    for (const event of events) dispatchEvent(event);
  };
  if (isReady()) return setTimeout(run, 0);
  const interval = setInterval(() => {
    if (!isReady()) return;
    clearInterval(interval);
    run();
  }, 20);
})();
`;
    }
}
