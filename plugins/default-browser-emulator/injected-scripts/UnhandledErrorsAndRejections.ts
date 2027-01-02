import type { ScriptInput } from './_utils';

export type Args = {
  preventDefaultUncaughtError: boolean;
  preventDefaultUnhandledRejection: boolean;
};

export function main({
  args,
  utils: { replaceFunction, ReflectCached, replaceGetter, replaceSetter },
}: ScriptInput<Args>) {
  if (!args.preventDefaultUncaughtError && !args.preventDefaultUnhandledRejection) return;

  // Events whose default Hero prevented, and of those, the ones the page prevented as well
  const preventedByHero = new WeakSet<Event>();
  const preventedByPage = new WeakSet<Event>();

  // Patched once, when the script loads: redefining these for each event would change Event.prototype after load.
  // Both call Chrome's own function first, so a wrong `this` fails with Chrome's own error.
  replaceFunction(Event.prototype, 'preventDefault', (target, thisArg, argArray) => {
    const result = ReflectCached.apply(target, thisArg, argArray);
    if (preventedByHero.has(thisArg)) preventedByPage.add(thisArg);
    return result;
  });
  replaceGetter(Event.prototype, 'defaultPrevented', (target, thisArg, argArray) => {
    const result = ReflectCached.apply(target, thisArg, argArray);
    if (preventedByHero.has(thisArg)) return preventedByPage.has(thisArg);
    return result;
  });
  // the legacy way to read and prevent the default
  replaceGetter(Event.prototype, 'returnValue', (target, thisArg, argArray) => {
    const result = ReflectCached.apply(target, thisArg, argArray);
    if (preventedByHero.has(thisArg)) return !preventedByPage.has(thisArg);
    return result;
  });
  replaceSetter(Event.prototype, 'returnValue', (target, thisArg, argArray) => {
    const result = ReflectCached.apply(target, thisArg, argArray);
    if (preventedByHero.has(thisArg) && !argArray[0]) preventedByPage.add(thisArg);
    return result;
  });

  // Not in a dedicated worker: Chrome only fires the page's worker.onerror for an error the worker didn't prevent
  const isDedicatedWorker = 'DedicatedWorkerGlobalScope' in self;
  if (args.preventDefaultUncaughtError && !isDedicatedWorker) {
    self.addEventListener('error', preventDefault);
  }
  if (args.preventDefaultUnhandledRejection) {
    self.addEventListener('unhandledrejection', preventDefault);
  }

  function preventDefault(event: ErrorEvent | PromiseRejectionEvent) {
    // already prevented by the page: nothing to hide
    if (!event.defaultPrevented) {
      event.preventDefault();
      preventedByHero.add(event);
    }
    // Nothing else: Hero used to log the error with the page's own console.error, which a page that replaced
    // console.error saw called with Hero's message, and logging the error read its properties (#178)
  }
}
