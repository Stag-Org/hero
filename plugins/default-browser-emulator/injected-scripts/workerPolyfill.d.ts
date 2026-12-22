import type { ScriptInput } from './_utils';
export type Args = {
    byWorkerType: {
        [workerType in 'dedicated-worker' | 'shared-worker' | 'service-worker']?: {
            add?: any[];
            remove?: any[];
            reorder?: any[];
        };
    };
};
export declare function main({ args, targetType, utils: { addDescriptorAfterProperty, buildDescriptor, getObjectAtPath, reorderDescriptor, reorderNonConfigurableDescriptors, PathToInstanceTracker, }, }: ScriptInput<Args>): void;
