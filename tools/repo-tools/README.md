# Repository tools

The build, lint and version scripts this repository used to install as `@ulixee/repo-tools` 1.0.34
(MIT, Ulixee; see `LICENSE.md`). Its last release was in October 2024, so the fork keeps its own copy
(issue #59, step 1). Behaviour is unchanged; their dependencies are the root `package.json`'s dev
dependencies.

- `tsconfig.json`: the base TypeScript config that the root `tsconfig.json` extends.
- `eslint.js`: the ESLint config (`monorepo(rootDir)`) that the root `.eslintrc.js` builds on.
- `bin/after-build.js` (`yarn copy:build`, `yarn copy:dist`): copies each workspace's non-TypeScript
  files into `build/` (or `build-dist/` with `--dist`) and writes the packages' final `package.json`
  files (`transformPackageJsons.js`).
- `bin/paths.js`: rewrites paths in the built files so they point into the build tree
  (`adjustPaths.js`).
- `bin/version-bump.js` (`yarn version:bump`) and `bin/version-check.js` (`yarn version:check`).

`double-agent/` still installs `@ulixee/repo-tools` on its own; it moves with the research tools in
#59's step 2.
