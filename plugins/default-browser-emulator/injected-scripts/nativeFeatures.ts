import type { ScriptInput } from './_utils';

export type Args = {
  // Chrome's own interfaces the profile's operating system doesn't have (lib/helpers/linuxFlaggedFeatures, #98)
  deleteGlobals: string[];
  deleteFromNavigator: string[];
};

export function main({ args, utils: { ObjectCached } }: ScriptInput<Args>) {
  for (const name of args.deleteGlobals ?? []) {
    if (name in self) delete (self as any)[name];
  }
  const navigatorPrototype = ObjectCached.getPrototypeOf(self.navigator);
  for (const name of args.deleteFromNavigator ?? []) {
    if (ObjectCached.hasOwn(navigatorPrototype, name)) delete navigatorPrototype[name];
  }
}
