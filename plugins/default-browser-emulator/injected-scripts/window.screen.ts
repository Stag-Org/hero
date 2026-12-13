import type { ScriptInput } from './_utils';

export type Args = {
  unAvailHeight?: number;
  unAvailWidth?: number;
  // where the available area starts (below a menu bar at the top, right of a taskbar on the left)
  availTop?: number;
  availLeft?: number;
  colorDepth?: number;
};

export function main({ args, utils: { replaceGetter } }: ScriptInput<Args>) {
  replaceGetter(
    window.screen,
    'availHeight',
    () => window.screen.height - (args.unAvailHeight ?? 0),
    { onlyForInstance: true },
  );
  replaceGetter(window.screen, 'availWidth', () => window.screen.width - (args.unAvailWidth ?? 0), {
    onlyForInstance: true,
  });

  // the headless screen starts at 0
  for (const key of ['availTop', 'availLeft']) {
    const value = args[key];
    if (value && key in window.screen) {
      replaceGetter(window.screen, key as any, () => value, { onlyForInstance: true });
    }
  }

  const colorDepth = args.colorDepth;
  if (colorDepth) {
    replaceGetter(window.screen, 'colorDepth', () => colorDepth, { onlyForInstance: true });
    replaceGetter(window.screen, 'pixelDepth', () => colorDepth, { onlyForInstance: true });
  }
}
