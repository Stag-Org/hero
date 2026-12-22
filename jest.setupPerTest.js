// Tests serve https from local servers with a throwaway certificate. Hero verifies website certificates by default,
// so the suite opts out here. Tests of certificate verification turn it back on (see agent/main/test/certificates.test).
process.env.ULX_MITM_ALLOW_INSECURE ??= 'true';
// eslint-disable-next-line import/no-extraneous-dependencies
const SetupAwaitedHandler = require('@stag-org/hero/lib/SetupAwaitedHandler');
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