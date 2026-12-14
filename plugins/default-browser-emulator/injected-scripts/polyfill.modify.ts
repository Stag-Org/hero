import type { ScriptInput } from './_utils';

export type Args = {
  itemsToModify: any[];
};

export function main({
  args,
  utils: {
    getObjectAtPath,
    toOriginalFn,
    overriddenFns,
    nativeToStringFunctionString,
    getParentAndProperty,
    getDescriptorInHierarchy,
    replaceGetter,
    replaceFunction,
    ObjectCached,
    ReflectCached,
    invocationReturnOrThrow,
    OtherInvocationsTracker,
    PathToInstanceTracker,
  },
}: ScriptInput<Args>) {
  for (const itemToModify of args.itemsToModify) {
    try {
      if (itemToModify.propertyName === '_$function') {
        const func = getObjectAtPath(itemToModify.path);
        overriddenFns.set(func, itemToModify.property);
        toOriginalFn.set(func, itemToModify.property);
      }
      if (
        itemToModify.propertyName === '_$setToStringToString' ||
        itemToModify.propertyName === '_$getToStringToString'
      ) {
        nativeToStringFunctionString = itemToModify.property;
        continue;
      }

      // Currently not supported
      if (itemToModify.path.includes('new()')) {
        continue;
      }

      const parts = getParentAndProperty(itemToModify.path);
      if (!parts) throw new Error('failed to find parent and property');
      const property = parts.property;
      const parent = parts.parent;
      const descriptorInHierarchy = getDescriptorInHierarchy(parent, property);
      if (!descriptorInHierarchy) {
        console.warn('Descriptor not found for polyfill', itemToModify);
        continue;
      }
      const { descriptor } = descriptorInHierarchy;

      if (itemToModify.propertyName === '_$value') {
        if (descriptor.get) {
          descriptor.get = replaceGetter(parent, property, () => itemToModify.property).get;
        } else {
          descriptor.value = itemToModify.property;
          ObjectCached.defineProperty(parent, property, descriptor);
        }
      } else if (itemToModify.propertyName === '_$get') {
        overriddenFns.set(descriptor.get!, itemToModify.property);
        toOriginalFn.set(descriptor.get!, itemToModify.property);
      } else if (itemToModify.propertyName === '_$set') {
        overriddenFns.set(descriptor.set!, itemToModify.property);
        toOriginalFn.set(descriptor.set!, itemToModify.property);
      } else if (itemToModify.propertyName.startsWith('_$otherInvocation')) {
        // A random id (eg RTCPeerConnection.startDiagnosticLogging's session id) differs on every call, not
        // between operating systems: replaying a recorded one skips the real call and its side effects.
        if (isRandomId(itemToModify.property)) continue;

        const ReflectCachedHere = ReflectCached;
        const invocationReturnOrThrowHere = invocationReturnOrThrow;
        const OtherInvocationsTrackerHere = OtherInvocationsTracker;
        // One replacement per function, on the original prototype so 'this' rebinding is possible. Replacing it
        // again for each other invocation would wrap the first replacement.
        if (!OtherInvocationsTracker.basePaths.has(itemToModify.path)) {
          replaceFunction(parent, property, (target, thisArg, argArray) => {
            const otherInvocation = OtherInvocationsTrackerHere.getOtherInvocation(
              itemToModify.path,
              thisArg,
            );

            return otherInvocation !== undefined
              ? invocationReturnOrThrowHere(otherInvocation.invocation, otherInvocation.isAsync)
              : ReflectCachedHere.apply(target, thisArg, argArray);
          });
        }

        const otherKey = itemToModify.propertyName;
        OtherInvocationsTracker.addOtherInvocation(
          itemToModify.path,
          otherKey,
          itemToModify.property,
        );
      }
    } catch (err) {
      let log = `ERROR changing prop ${itemToModify.path}.${itemToModify.propertyName}`;
      if (err instanceof Error) {
        log += `\n${err.stack}`;
      }
      console.error(log);
    }
  }

  PathToInstanceTracker.updateAllReferences();
}

function isRandomId(value: unknown): boolean {
  return (
    typeof value === 'string' &&
    /^[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(value)
  );
}
