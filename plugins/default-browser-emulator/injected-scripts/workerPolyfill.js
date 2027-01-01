"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.main = main;
function main({ args, targetType, utils: { addDescriptorAfterProperty, buildDescriptor, getObjectAtPath, getSharedStorage, reorderDescriptor, reorderNonConfigurableDescriptors, PathToInstanceTracker, }, }) {
    if (typeof self === 'undefined' || !('WorkerGlobalScope' in self))
        return;
    let workerType = 'dedicated-worker';
    if (targetType === 'shared_worker')
        workerType = 'shared-worker';
    else if (targetType === 'service_worker')
        workerType = 'service-worker';
    const found = args.byWorkerType[workerType];
    if (!found)
        return;
    const polyfill = found;
    const storage = getSharedStorage();
    if (args.deferUntilBeforeScriptExecution && storage) {
        storage.runBeforeScriptExecution = () => {
            delete storage.runBeforeScriptExecution;
            applyPolyfill();
        };
        return;
    }
    applyPolyfill();
    function applyPolyfill() {
        for (const item of polyfill.remove ?? []) {
            try {
                const parent = getObjectAtPath(item.path);
                delete parent[item.propertyName];
            }
            catch (err) {
                console.error(`ERROR deleting prop ${item.path}.${item.propertyName}`, err);
            }
        }
        for (const item of polyfill.add ?? []) {
            try {
                addDescriptorAfterProperty(item.path, item.prevProperty, item.propertyName, buildDescriptor(item.property, `${item.path}.${item.propertyName}`.replace('window.', '')));
            }
            catch (err) {
                console.error(`ERROR adding polyfill ${item.path}.${item.propertyName}`, err);
            }
        }
        for (const { propertyName, prevProperty, throughProperty, path } of polyfill.reorder ?? []) {
            try {
                if (!path.includes('.prototype')) {
                    reorderNonConfigurableDescriptors(path, propertyName, prevProperty, throughProperty);
                }
                else {
                    reorderDescriptor(path, propertyName, prevProperty, throughProperty);
                }
            }
            catch (err) {
                console.error(`ERROR adding order polyfill ${path}->${propertyName}`, err);
            }
        }
        PathToInstanceTracker.updateAllReferences();
    }
}
