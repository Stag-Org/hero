# @stag-org/repo-tools

The build, lint and version tools of this repository: a copy of `@ulixee/repo-tools` 1.0.34 (MIT;
see `LICENSE.md`), whose last release was in October 2024 (issue #59, step 1). The scripts
behave as they did there.

This repository runs them from this folder (the root `package.json` scripts, `biome.jsonc` and
`tsconfig.json`). DoubleAgent installs them as the `@stag-org/repo-tools` package from GitHub
Packages, because its server builds `research/double-agent/` without the rest of the repository.

- `tsconfig.json`: the base TypeScript config that the root `tsconfig.json` extends.
- `biome-shared.jsonc`: the Biome config (formatter and lint rules) that the root `biome.jsonc` extends,
  and `biome-plugins/`, its GritQL rules (`no-object-reflect-members.grit` keeps the browser emulator's
  page scripts on the references they capture). 2.0.0 replaced `eslint.js` and its ESLint plugins.
- `testDirectories.js`: the workspace packages whose tests `vitest.config.mjs` (and `research/vitest.config.mjs`) run.
- `bin/after-build.js` (`pnpm run copy:dist`; DoubleAgent's standalone build runs it without `--dist`): copies
  each workspace's non-TypeScript files into `build-dist/` (or `build/`) and writes the packages' final
  `package.json` files (`transformPackageJsons.js`). This repository compiles in place, so its own
  development build copies nothing (#59).
- `bin/paths.js`: rewrites paths in the built files so they point into the build tree
  (`adjustPaths.js`).
- `bin/version-bump.js` (`pnpm run version:bump`) and `bin/version-check.js` (`pnpm run version:check`).
  The check reports mismatches without writing manifests. Run `pnpm run version:fix` to update
  workspace dependency pins, including optional dependencies and build or distribution overrides.
  `version-bump` runs `pnpm exec lerna version`, so the project must declare both `@lerna-lite/cli` (the
  `lerna` command) and `@lerna-lite/version`: an isolated install links only declared packages' commands (#373).
- `bin/release-version-check.js`: the Release workflow's check that every package a release
  publishes has the release version (`releaseVersionCheck.js`, see `RELEASING.md`). Not a bin of the
  package. `node --test test/releaseVersionCheck.test.js` runs it on a mismatched fixture.

## Moving to 2.0.0

2.0.0 moves the tools to TypeScript 7.1, Biome and Vitest (#340). A project that extends this package's files:

- **TypeScript 7.1.** `tsconfig.json` sets `module: "node20"` and `moduleResolution: "node16"`, so
  `exports` maps are followed, and `types: ["node", "vitest/globals"]`. It turns off what TypeScript 7
  turns on by default (`strict`, `noUncheckedSideEffectImports`) and drops what it no longer accepts
  (`esModuleInterop: false`, `downlevelIteration`). With `esModuleInterop` on, call or construct the
  default import of a CommonJS module (`import moment from 'moment'`), not a namespace import, and spy on
  a built-in's members through `import Os = require('os')`. Install `typescript` ~7.1 and `vitest` ~5.1.
  A tool that needs the TypeScript 5 compiler API takes it from `@typescript/typescript6`.
- **Biome.** `eslint.js` is gone: extend `biome-shared.jsonc` from your `biome.jsonc`
  (`"extends": ["./node_modules/@stag-org/repo-tools/biome-shared.jsonc"]`) and install `@biomejs/biome`
  2.6. Comments that turned ESLint rules off become `// biome-ignore lint/<group>/<rule>: <reason>`, and
  `// prettier-ignore` becomes `// biome-ignore format: <reason>`.
- **Vitest.** `jest.fn`, `jest.spyOn` and the fake timers are `vi.*`; `test.failing` is `test.fails`;
  `jest.retryTimes(n)` is a `{ retry: n }` option on `describe` or `test`.

## Bins

`stag-repo-after-build`, `stag-repo-adjust-paths`, `stag-repo-version-bump` and
`stag-repo-version-check` (the `ulx-repo-*` bins of `@ulixee/repo-tools`). `package-check` was not
copied: nothing here used it.

## Publishing

The package has its own version, not the Hero release version. To publish a change, bump `version`
in `package.json` in the same pull request, and after it merges run the "Publish repo-tools"
workflow (a release's "Publish Packages" run also publishes it). A version that is already published
is skipped.

Lint and Test also runs `bin/undeclared-dependencies-check.js` from the repository root: it fails when a
workspace package imports a package its `package.json` doesn't declare (a package listed in its
`optionalImports` is one a tool loads only when someone installed it by hand). The files no workspace package
owns (`docs/`, `scripts/`, `.github/scripts/` and the like) are checked against the root `package.json`; it
stops at any folder with a `package.json` of its own, and skips `docker/`, whose files run inside the image.
Since 2.0.2 it reads code in `data/` folders too. A matching `@types` package only satisfies type-only
imports. After the package manifests and paths are finalized, `build:dist` also runs this check with
`--declarations` against the emitted declarations in public packages under `build-dist/`. Imports there
must be declared as dependencies, optional dependencies or peers. The shared interfaces package can
be installed on either side of a connection. Consumers that check the client plugin or Core registry
declarations should install the corresponding optional peer (`@stag-org/hero` or `@stag-org/hero-core`).
This script is internal to the repository.

Lint and Test runs `bin/published-check.js`, which fails when this folder differs from the published
package of its version, so a change can't ship under a number DoubleAgent already installs. Not a bin
of the package.
