"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.requireAll = requireAll;
exports.chromiumVersions = chromiumVersions;
// Settle the entire group so other writes and cleanup cannot outlive the caller.
async function requireAll(inputs, save) {
    const settled = await Promise.allSettled(inputs);
    save?.();
    const failures = settled
        .filter(result => result.status === 'rejected')
        .map(result => result.reason);
    if (failures.length)
        throw new AggregateError(failures, 'Required dataset tasks failed');
}
function chromiumVersions(raw) {
    // Chromium also has non-release refs, for example pre_blink_merge.
    const versions = Array.isArray(raw)
        ? raw.filter((tag) => typeof tag === 'string' && /^\d+\.\d+\.\d+\.\d+$/.test(tag))
        : [];
    if (!versions.length)
        throw new Error('No Chromium version tags found');
    return versions;
}
//# sourceMappingURL=requiredInputs.js.map