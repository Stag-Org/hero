import type { ScriptInput } from './_utils';

export type Args = {
  concurrency: number;
};
export function main({ args, utils: { replaceGetter, ReflectCached } }: ScriptInput<Args>) {
  // any navigator of the session, also one from another frame (#98); Chrome's getter checks the receiver first
  replaceGetter(self.navigator, 'hardwareConcurrency', (target, thisArg, argArray) => {
    ReflectCached.apply(target, thisArg, argArray);
    return args.concurrency;
  });
}
