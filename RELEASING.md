# Releasing Hero

How this fork numbers, describes and publishes its releases (issue #60).

## What a release promises

The **public surface** is what code outside this repository can depend on:

- the client API of `@stag-org/hero` and `@stag-org/hero-playground` (classes, methods, options and
  the values they return);
- Core's API: `HeroCore` (statics such as `allowDynamicPluginLoading`), `Core.start` options,
  `CoreServer`, and the session options a client sends;
- the plugin interfaces in `@stag-org/unblocked-specification` and `@stag-org/hero-interfaces` (Core
  plugins, client plugins, emulator and human-emulator plugins, network hooks);
- the emulator data layout (`emulator-data/as-chrome-N-0/as-<os>/`) that
  `@stag-org/default-browser-emulator` reads;
- environment variables (`ULX_*`, `HERO_*`) and command-line tools (`hero-ad-blocker`, `hero-mcp`);
- the Node.js versions and operating systems in the README's support matrix.

A change is **breaking** when code or a deployment that worked against the previous release can stop
working or silently change result without being edited: removing or renaming any of the above,
changing a default that changes what a script gets back (for example `getJsValue` running in the
isolated world), refusing something that used to be accepted (certificate checks, Core's stricter
defaults), dropping a Node.js version or an emulated Chrome version, or changing the data layout.

These are **not** breaking: changes to what a website can observe (fingerprints, timing, header
order, input events) that make Hero closer to a real Chrome, a new default Chrome, new options whose
default keeps the old behaviour, dependency updates, and fixes to behaviour that contradicted the
docs.

Every breaking change gets a **BREAKING CHANGES** entry in `CHANGELOG.md` and an item under
"Breaking changes" in `MIGRATING.md` with before-and-after code and how to keep the old behaviour.

## Version numbers

The fork continues Ulixee's `2.0.0-alpha.N` line (Ulixee's last release was `2.0.0-alpha.34`). While
the version is an alpha, every release increments `N`, and any release may contain breaking changes,
listed as above.

The fork leaves the alpha line with `2.0.0` once the open issues that change defaults have landed
(the website-visible leaks under #36 and the identity work). From `2.0.0` on, versions follow
[Semantic Versioning](https://semver.org): breaking changes bump the major version, new features the
minor version, and fixes the patch version. All published packages share one version.

## Cadence

- **Each new default Chrome is a release.** Chrome ships a new major version every two weeks (since
  Chrome 153). The fork moves its default when it has collected profile and emulator data for that
  Chrome (see #1), and releases right after.
- **Otherwise, release when a set of fixes or features has landed**, rather than letting `main`
  drift from the newest release for weeks.
- **Chrome support window.** A Chrome version stays supported (its emulator data is kept and the
  weekly Test Matrix run can test it) until two newer defaults have shipped. Ulixee's data for older
  versions stays in the data repository but is not tested.

## Changelog

`CHANGELOG.md` has one entry per release, newest first, in the
[Conventional Commits](https://conventionalcommits.org) layout that `commitlint.config.js` enforces
on commit messages: BREAKING CHANGES, Features, Bug Fixes, each line naming its package scope, issue
and pull request. `MIGRATING.md` tags each item with the release it first shipped in; items on
`main` are tagged Unreleased until the release that ships them.

## Steps

1. **Prepare.** In a pull request: bump every package to the new version (`lerna.json`, each
   `package.json` version and the `@stag-org/*` dependency versions) except DoubleAgent's (step 4),
   add the `CHANGELOG.md` entry, and move the `MIGRATING.md` items from Unreleased to the new
   version. Merge it when its checks
   pass, and wait for the Test Matrix run on `main` to pass.
   `node tools/repo-tools/bin/release-version-check.js` checks the versions locally (step 2 runs it).
2. **Dry run.** Start the **Release** workflow on `main` with `dry_run` on (the default). It checks
   that every published package has the version and depends on the others at that version, that
   neither the tag nor the packages exist yet, that `CHANGELOG.md` has the version and `MIGRATING.md`
   has nothing Unreleased, and that the Test Matrix passed on that commit (a commit that changed only
   files the Test Matrix skips, such as Markdown, has no run of its own: then the last commit before
   it whose run passed counts); then it builds the Go `connect` binaries. Nothing is tagged or
   published. The published packages are the workspace packages that are not private once their
   `package.dist.json` is applied (so `commons` and `net` are), except `tools/repo-tools`.
3. **Release.** Start it again with `dry_run` off. After the same checks and build it pushes the tag
   `v<version>`, creates the GitHub release with those binaries and the version's `CHANGELOG.md`
   section as its notes, and publishes each `@stag-org` package to GitHub Packages (the "Publish
   Packages" workflow). A failed check or build stops the run before anything is tagged, so it can
   be started again once fixed. If it fails after pushing the tag, use **Re-run failed jobs**: a new
   run stops at the existing tag, but a re-run of the failed job accepts the tag at the same commit
   and finishes the release. If only publishing fails part way, run "Publish Packages" with the tag:
   it skips versions that are already published. Last, the run builds, checks and publishes the Hero
   Core service image (`ghcr.io/stag-org/hero-core-service`, see [docker/README.md](docker/README.md#publish-it)); if only that fails, run "Core Service
   Image" with the version and `publish` checked.
4. **DoubleAgent.** `research/double-agent/` also builds on its own (the DoubleAgent server and the Rsync
   workflow install it from `research/double-agent/pnpm-lock.yaml`), and there its `@stag-org` dependencies
   come from GitHub Packages. Its lockfile can name a version only once that version is published,
   and Lint and Test fails when the lockfile doesn't match the `package.json` files, so the release
   pull request leaves DoubleAgent at the previous version. Once the packages are published, in a
   second pull request: bump the `package.json` files in `research/double-agent/` and the
   `@double-agent/*` versions the other research packages depend on, add the new `@stag-org`
   versions to `minimumReleaseAgeExclude` in `research/double-agent/pnpm-workspace.yaml` (they are
   newer than pnpm's minimum release age), run `pnpm install` in `research/double-agent/` and
   `pnpm install --lockfile-only` in `research/`, merge it, then start the Rsync workflow by hand.
   The release does not start a deploy itself: the Release workflow creates it with the
   repository's workflow token, and GitHub starts no workflow from an event that token causes, so
   Rsync's `release: published` trigger fires only for a release made by a person.

Only the repository's own workflow token is used: no step runs on a developer's machine.

`@stag-org/repo-tools` (`tools/repo-tools`, the build tools DoubleAgent installs) has its own version.
"Publish Packages" also publishes it when that version is new; to publish a change between releases,
bump its version and run the "Publish repo-tools" workflow.

**Starting a release manually.** Dispatch [Release](.github/workflows/release.yml) on `main`
using steps 2 and 3 above. Leave tag creation to that workflow. Pushing a tag yourself can
block its version check before it builds the binaries.

Use [Publish Packages](.github/workflows/publish-packages.yml) to retry package publication
only after the GitHub release for the tag contains the `connect_*.gz` archives and
`connect.checksum`. If Release pushed the tag and failed while creating the release, use
**Re-run failed jobs** on that same run to finish uploading the assets.

## Registry

**Decision: the packages stay internal to Stag-Org** (2026-12-15, #60). They are published to GitHub
Packages, and installing them needs a token with `read:packages` from a member account. Hero's
Chrome packages download Chrome from a container registry visible only to Stag-Org
(`ghcr.io/stag-org/chrome-builds`), so packages on the
public npm registry still wouldn't run for someone outside the organization: they would also need
Chrome builds they can download. The Hero Core service image contains both, so its package must never
be made public either. Outside users aren't a goal. If that changes, both the packages
and the Chrome builds need a public home, and this section records the new decision.
