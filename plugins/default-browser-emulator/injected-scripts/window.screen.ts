import type { ScriptInput } from './_utils';

export type Args = {
  unAvailHeight?: number;
  unAvailWidth?: number;
  // where the available area starts (below a menu bar at the top, right of a taskbar on the left)
  availTop?: number;
  availLeft?: number;
  colorDepth?: number;
};

export function main({
  args,
  utils: { replaceGetter, ReflectCached, ObjectCached },
}: ScriptInput<Args>) {
  // Every Screen of the session is the same screen, so the replacements answer for any Screen object, including one
  // from another frame: frame A's getter called on frame B's screen gives the same value as B's own (#98). Chrome's
  // getter runs first, so a call on anything that isn't a Screen throws its own error.
  // The screen of a frame that was removed has no size, and Chrome answers 0 for everything else about it too.
  const screenPrototype = ObjectCached.getPrototypeOf(window.screen);
  const getHeight = ObjectCached.getOwnPropertyDescriptor(screenPrototype, 'height')!.get!;
  const getWidth = ObjectCached.getOwnPropertyDescriptor(screenPrototype, 'width')!.get!;
  const replaceScreenGetter = (key: keyof Screen, value: (screen: Screen) => number): void => {
    replaceGetter(window.screen, key, (target, thisArg, argArray) => {
      const result = ReflectCached.apply(target, thisArg, argArray);
      if (!ReflectCached.apply(getHeight, thisArg, [])) return result;
      return value(thisArg);
    });
  };

  replaceScreenGetter(
    'availHeight',
    screen => (ReflectCached.apply(getHeight, screen, []) as number) - (args.unAvailHeight ?? 0),
  );
  replaceScreenGetter(
    'availWidth',
    screen => (ReflectCached.apply(getWidth, screen, []) as number) - (args.unAvailWidth ?? 0),
  );

  // the headless screen starts at 0
  for (const key of ['availTop', 'availLeft']) {
    const value = args[key];
    if (value && key in window.screen) {
      replaceScreenGetter(key as any, () => value);
    }
  }

  const colorDepth = args.colorDepth;
  if (colorDepth) {
    replaceScreenGetter('colorDepth', () => colorDepth);
    replaceScreenGetter('pixelDepth', () => colorDepth);
  }
}
