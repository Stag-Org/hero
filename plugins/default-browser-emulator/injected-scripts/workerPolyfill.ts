import type { ScriptInput } from './_utils';

/**
 * The DOM polyfill for workers (#271): what a worker of the emulated operating system has that a worker on the host
 * doesn't, and the other way round (for example a macOS worker has BarcodeDetector and no Notification.prototype.image,
 * a Linux worker the opposite). Each kind of worker has its own globals and order, so the data has one polyfill per
 * kind. Paths start at `window`, which the helpers read as the worker's global scope.
 */
export type Args = {
  byWorkerType: {
    [workerType in 'dedicated-worker' | 'shared-worker' | 'service-worker']?: {
      add?: any[];
      remove?: any[];
      reorder?: any[];
    };
  };
};

export function main({
  args,
  targetType,
  utils: {
    addDescriptorAfterProperty,
    buildDescriptor,
    getObjectAtPath,
    reorderDescriptor,
    reorderNonConfigurableDescriptors,
    PathToInstanceTracker,
  },
}: ScriptInput<Args>) {
  if (typeof self === 'undefined' || !('WorkerGlobalScope' in self)) return;

  let workerType: keyof Args['byWorkerType'] = 'dedicated-worker';
  if (targetType === 'shared_worker') workerType = 'shared-worker';
  else if (targetType === 'service_worker') workerType = 'service-worker';
  const polyfill = args.byWorkerType[workerType];
  if (!polyfill) return;

  for (const item of polyfill.remove ?? []) {
    try {
      const parent = getObjectAtPath(item.path);
      delete parent[item.propertyName];
    } catch (err) {
      console.error(`ERROR deleting prop ${item.path}.${item.propertyName}`, err);
    }
  }

  for (const item of polyfill.add ?? []) {
    try {
      addDescriptorAfterProperty(
        item.path,
        item.prevProperty,
        item.propertyName,
        buildDescriptor(item.property, `${item.path}.${item.propertyName}`.replace('window.', '')),
      );
    } catch (err) {
      console.error(`ERROR adding polyfill ${item.path}.${item.propertyName}`, err);
    }
  }

  for (const { propertyName, prevProperty, throughProperty, path } of polyfill.reorder ?? []) {
    try {
      if (!path.includes('.prototype')) {
        reorderNonConfigurableDescriptors(path, propertyName, prevProperty, throughProperty);
      } else {
        reorderDescriptor(path, propertyName, prevProperty, throughProperty);
      }
    } catch (err) {
      console.error(`ERROR adding order polyfill ${path}->${propertyName}`, err);
    }
  }

  PathToInstanceTracker.updateAllReferences();
}
