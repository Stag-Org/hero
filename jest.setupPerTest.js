// Tests serve https from local servers with a throwaway certificate. Hero verifies website certificates by default,
// so the suite opts out here. Tests of certificate verification turn it back on (see agent/main/test/certificates.test).
process.env.ULX_MITM_ALLOW_INSECURE ??= 'true';
// a file of the build tree, not a dependency: the root package declares none of the workspaces (#59). Jest keys
// modules by real path, so this is the copy the tests get through @stag-org/hero.
const SetupAwaitedHandler = require('./client/lib/SetupAwaitedHandler');
// Jest tries to deeply recursively extract properties from objects when a test breaks - this does not play nice with AwaitedDom
const originGetProperty = SetupAwaitedHandler.delegate.getProperty;
SetupAwaitedHandler.delegate.getProperty = function getProperty(...args) {
    const parentPath = new Error().stack;
    if (parentPath.includes('deepCyclicCopy')) {
        return null;
    }
    // eslint-disable-next-line prefer-rest-params
    return originGetProperty(...args);
};
//# sourceMappingURL=jest.setupPerTest.js.map