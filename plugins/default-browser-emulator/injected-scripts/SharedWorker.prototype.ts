import type { ScriptInput } from './_utils';

export type Args = never;

export function main({
  hiddenKey,
  utils: { ObjectCached, ReflectCached, toOriginalFn },
}: ScriptInput<Args>) {
  if (typeof SharedWorker === 'undefined') {
    return;
  }

  const OriginalSharedWorker = SharedWorker;
  const originalSharedWorkerProperties = ObjectCached.getOwnPropertyDescriptors(SharedWorker);
  // one wrapped script per blob: URL, so constructions with the same URL still share one worker (#182)
  const wrappedUrls = new Map<string, string>();
  const MapGet = Map.prototype.get;
  const MapSet = Map.prototype.set;
  const createObjectURL = URL.createObjectURL;
  const StringStartsWith = String.prototype.startsWith;

  // Only loaded for Chrome before 158 (see needsSharedWorkerBlobWrapper): those start a shared worker built from a
  // blob: URL before the emulator's commands reach it, so its script waits here until the emulator is ready. The
  // worker's location is then the wrapper's URL.
  ObjectCached.defineProperty(self, 'SharedWorker', {
    value: function SharedWorker(this, ...argArray) {
      // Chrome checks the arguments, so they are passed on as given (new SharedWorker() must still throw)
      if (!new.target) {
        return ReflectCached.apply(OriginalSharedWorker, this, argArray);
      }

      let scriptURL: string | undefined;
      let isModule = false;
      try {
        const url = String(argArray[0]);
        if (ReflectCached.apply(StringStartsWith, url, ['blob:'])) scriptURL = url;
        const options = argArray[1];
        isModule = typeof options === 'object' && options !== null && options.type === 'module';
      } catch {}
      // a module can't be wrapped in a classic script: it keeps its URL and may run before the emulator
      if (!scriptURL || isModule) {
        return ReflectCached.construct(OriginalSharedWorker, argArray, new.target);
      }

      let wrappedUrl: string | undefined = ReflectCached.apply(MapGet, wrappedUrls, [scriptURL]);
      if (!wrappedUrl) {
        // read blob contents synchronously (the page may revoke its URL right after this call)
        const xhr = new XMLHttpRequest();
        try {
          xhr.open('GET', scriptURL, false);
          xhr.send();
        } catch {
          // The page's connect-src doesn't allow blob:, or the URL was revoked. Chrome decides what happens with it; a
          // worker that does start may run before the emulator, like a module.
          return ReflectCached.construct(OriginalSharedWorker, argArray, new.target);
        }
        const copyUrl = ReflectCached.apply(createObjectURL, URL, [
          new Blob([xhr.response], { type: 'text/javascript' }),
        ]);
        wrappedUrl = ReflectCached.apply(createObjectURL, URL, [
          new Blob([createScript(copyUrl)], { type: 'text/javascript' }),
        ]) as string;
        ReflectCached.apply(MapSet, wrappedUrls, [scriptURL, wrappedUrl]);
      }
      return ReflectCached.construct(
        OriginalSharedWorker,
        [wrappedUrl, ...argArray.slice(1)],
        new.target,
      );
    },
  });

  ObjectCached.defineProperties(SharedWorker, originalSharedWorkerProperties);
  SharedWorker.prototype.constructor = SharedWorker;
  toOriginalFn.set(SharedWorker, OriginalSharedWorker);

  // importScripts runs the original as a classic script in the worker's global scope, so its top-level
  // declarations stay globals
  function createScript(copyUrl: string) {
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
