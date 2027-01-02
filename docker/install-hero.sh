#!/usr/bin/env bash
# Installs Hero with pnpm into the current folder. Run by docker/Dockerfile as the hero user.
#   install-hero.sh <version or dist-tag>
set -euo pipefail

# Resolve a moving dist-tag once before selecting the Chrome installer or any Hero packages.
version="$(pnpm view "@stag-org/hero@${1:-latest}" version)"
if ! [[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?$ ]]; then
  echo "Expected one published Hero version, got '$version'" >&2
  exit 1
fi

# The Chrome package Hero's agent depends on (@stag-org/chrome-N-0) changes with the Hero version
chrome=$(pnpm view "@stag-org/unblocked-agent@$version" dependencies --json | node -e '
  const deps = JSON.parse(require("fs").readFileSync(0, "utf8"));
  const name = Object.keys(deps).find(x => /^@stag-org\/chrome-\d+-\d+$/.test(x));
  if (!name) process.exit(1);
  console.log(name);
')

# A flat node_modules, so pnpm exec finds install-browser-deps (a command of a dependency), and the
# three dependencies whose install scripts Hero needs: pnpm runs no others
cat > pnpm-workspace.yaml <<EOF
nodeLinker: hoisted
allowBuilds:
  better-sqlite3: true
  '@stag-org/unblocked-agent-mitm-socket': true
  '$chrome': true
# pnpm waits a day before it installs a new version; Stag-Org's own can be installed at once (the Release workflow
# builds the Core service image right after publishing them)
minimumReleaseAgeExclude:
  - '@stag-org/*'
EOF

# Not pnpm init: it would pin the newest pnpm (which pnpm then downloads) and make the folder an ES module.
# This requires only the major version of the pnpm that's installed.
printf '{ "name": "hero-app", "private": true, "devEngines": { "packageManager": { "name": "pnpm", "version": "%s", "onFail": "error" } } }\n' \
  "$(pnpm --version | cut -d. -f1)" > package.json
pnpm add "@stag-org/hero@$version" "@stag-org/hero-core@$version" "@stag-org/net@$version"
