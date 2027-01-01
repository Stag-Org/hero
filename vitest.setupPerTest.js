// Run in each test file before its tests (setupFiles in vitest.config.mjs).

// Tests serve https from local servers with a throwaway certificate. Hero verifies website certificates by default,
// so the suite opts out here. Tests of certificate verification turn it back on (see agent/main/test/certificates.test).
process.env.ULX_MITM_ALLOW_INSECURE ??= 'true';

// Vitest maps stack traces with its own Error.prepareStackTrace, under the flag that Hero's SourceMapSupport checks
// before installing its own. Tests run Hero's, as Hero does everywhere else; it maps the compiled tests' stacks too.
delete Error[Symbol.for('source-map-support')];
Error.prepareStackTrace = undefined;
require('./commons/lib/SourceMapSupport').SourceMapSupport.install();

// A file of the build tree, not a dependency: the root package declares none of the workspaces (#59). Node loads it
// and every module the tests require (Vitest only loads the test files), so this is the copy the tests get through
// @stag-org/hero.
const SetupAwaitedHandler = require('./client/lib/SetupAwaitedHandler');

// When a test fails, Vitest reads every property of the values involved, to send them to the main process and to
// print them. An AwaitedDOM node would answer each read with a command to the browser, so those reads get null.
const vitestReadsValue = /\bat (serializeValue|printDiffOrStringify|inspectProperty|inspectList)\b/;
const originGetProperty = SetupAwaitedHandler.delegate.getProperty;
SetupAwaitedHandler.delegate.getProperty = function getProperty(...args) {
  if (vitestReadsValue.test(new Error().stack)) return null;
  return originGetProperty(...args);
};

// Serialization can change the stack and make message enumerable. Preserve the error's
// class and name so a generic Error cannot replace a typed failure unnoticed.
expect.addEqualityTesters([
  function errorsEqualByTypeAndMessage(a, b) {
    if (!(a instanceof Error) || !(b instanceof Error)) return undefined;
    return a.constructor === b.constructor && a.name === b.name && a.message === b.message;
  },
]);

// A test file must close the sockets, servers and processes it opens (#251). Under Jest, one left open kept the
// run going until CI's timeout; Vitest ends each file's process regardless, so this check fails the file instead.
// Timers don't count: an unreferenced one doesn't keep Node running, and Hero's own end with their sessions.
const handleTypes = info =>
  info.filter(type => !['Timeout', 'Immediate', 'TTYWrap'].includes(type));
const openAtStart = handleTypes(process.getActiveResourcesInfo());
function leftOpen() {
  const remaining = [...openAtStart];
  const extra = [];
  for (const type of handleTypes(process.getActiveResourcesInfo())) {
    const at = remaining.indexOf(type);
    if (at === -1) extra.push(type);
    else remaining.splice(at, 1);
  }
  return extra;
}
function describeHandles() {
  return process
    ._getActiveHandles()
    .filter(handle => handle !== process.stdout && handle !== process.stderr)
    .map(handle => {
      const kind = handle.constructor?.name ?? 'handle';
      if (handle.spawnfile)
        return `${kind} ${handle.spawnfile} (pid ${handle.pid}, exit code ${handle.exitCode})`;
      if (handle.remotePort)
        return `${kind} ${handle.localPort} to ${handle.remoteAddress}:${handle.remotePort}`;
      if (typeof handle.address === 'function' && handle.address())
        return `${kind} on ${JSON.stringify(handle.address())}`;
      return kind;
    });
}
afterAll(async () => {
  // sockets and processes finish closing a moment after the file's last afterAll
  for (let waited = 0; waited < 5e3 && leftOpen().length; waited += 100) {
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  const extra = leftOpen();
  if (extra.length) {
    throw new Error(
      `The test file left open: ${extra.join(', ')}. Open now:\n  ${describeHandles().join('\n  ')}`,
    );
  }
}, 10e3);
