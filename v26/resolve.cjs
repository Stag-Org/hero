const { createRequire } = require('node:module');
const path = require('node:path');

// pnpm exposes only direct dependencies. Resolve transitive modules from their owners.
module.exports = function resolveInstall(root) {
  const req = createRequire(path.join(root, 'package.json'));
  for (const scope of ['@stag-org', '@ulixee']) {
    try {
      const playground = createRequire(req.resolve(`${scope}/hero-playground`));
      const core = createRequire(playground.resolve(`${scope}/hero-core`));
      let standalone = false;
      try {
        req.resolve(`${scope}/hero-core`);
      } catch {
        standalone = true;
      }
      return { req, scope, playground, core, standalone };
    } catch (error) {
      if (error.code !== 'MODULE_NOT_FOUND') throw error;
    }
  }
  // log-errors also accepts a directory containing just better-sqlite3.
  return { req, scope: '@stag-org', playground: req, core: req, standalone: false };
};
