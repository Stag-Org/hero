#!/usr/bin/env bash
# Runs the Stealth Score suites (the four detectors and DoubleAgent) on this machine: tier 3, "matching hardware".
# On a Mac, the macOS profile runs on the OS it claims, so the checks that depend on the OS count for it too.
# For Windows, use run-on-this-machine.ps1.
#
# Usage, after `pnpm run build` in the repository root and in research/ (#59):
#   research/stealth-score/scripts/run-on-this-machine.sh
#
# - Everything is served by the tests on this machine (127.0.0.1); no bot-protected site is contacted.
# - Reports go to research/stealth-score/reports/<date>-<os>/ (gitignored). Keep them local.
# - Needs: openssl, git, and DoubleAgent's four host names on 127.0.0.1 (hosts.sh adds them).
set -euo pipefail

research="$(cd "$(dirname "$0")/../.." && pwd)"
repo="$(dirname "$research")"
if [ ! -f "$research/stealth-score/lib/doubleAgent.js" ] || [ ! -d "$research/node_modules" ]; then
  echo "Build first: run \`pnpm run build\` in $repo, then in $research" >&2
  exit 1
fi

browser_id=$(cd "$research/stealth-score" && node -e "console.log(require('@stag-org/default-browser-emulator').defaultBrowserEngine.id)")
echo "Default Chrome: $browser_id"

# 1. Real Chrome profiles for that Chrome (a clone beside this repository, DA_PROFILES_DATA_DIR, or a cached sparse
#    clone of the default Chrome's profiles only).
profiles="${DA_PROFILES_DATA_DIR:-}"
if [ -z "$profiles" ] && [ -d "$repo/../browser-profile-data/profiles" ]; then
  profiles="$(cd "$repo/../browser-profile-data" && pwd)"
fi
if [ -z "$profiles" ]; then
  profiles="${XDG_CACHE_HOME:-$HOME/.cache}/hero-stealth-score/browser-profile-data"
  if [ ! -d "$profiles/.git" ]; then
    git clone --depth 1 --filter=blob:none --sparse https://github.com/Stag-Org/browser-profile-data "$profiles"
  fi
  git -C "$profiles" pull --quiet --depth 1 || true
  git -C "$profiles" sparse-checkout set --no-cone "/profiles/*--$browser_id/"
fi
if ! ls -d "$profiles"/profiles/*--"$browser_id" >/dev/null 2>&1; then
  echo "$profiles has no profiles for $browser_id. Update it (git pull) or set DA_PROFILES_DATA_DIR." >&2
  exit 1
fi
echo "Real Chrome profiles: $profiles"

# 2. A self-signed certificate for DoubleAgent's host names. Hero accepts it in tests (ULX_MITM_ALLOW_INSECURE);
#    the control accepts only this certificate's key. -config works with OpenSSL and macOS's LibreSSL alike.
certs="$research/double-agent/collect/certs"
if [ ! -f "$certs/fullchain.pem" ] || [ ! -f "$certs/privkey.pem" ]; then
  config="$(mktemp)"
  printf '[req]\ndistinguished_name=dn\n[dn]\n[san]\nsubjectAltName=%s\n' \
    'DNS:double-agent.collect,DNS:sub.double-agent.collect,DNS:tls.double-agent.collect,DNS:double-agent-external.collect' \
    >"$config"
  openssl req -x509 -newkey rsa:2048 -nodes -keyout "$certs/privkey.pem" -out "$certs/fullchain.pem" -days 30 \
    -subj "/CN=double-agent.collect" -extensions san -config "$config"
  rm -f "$config"
fi

# 3. DoubleAgent's host names must resolve to this machine. This script doesn't edit /etc/hosts itself; hosts.sh does.
hosts="double-agent.collect sub.double-agent.collect tls.double-agent.collect double-agent-external.collect"
wrong=$(node -e "
  const dns = require('dns').promises;
  Promise.all(process.argv.slice(1).map(h => dns.lookup(h).then(x => x.address, () => 'nothing')
    .then(a => (a === '127.0.0.1' || a === '::1' ? '' : h)))).then(x => console.log(x.filter(Boolean).join(' ')));
" $hosts)
if [ -n "$wrong" ]; then
  echo "These host names must resolve to 127.0.0.1: $wrong" >&2
  echo "Add them once with (\`remove\` takes them out again):" >&2
  echo "  sudo '$research/stealth-score/scripts/hosts.sh' add" >&2
  exit 1
fi

# 4. Run both suites.
reports="$research/stealth-score/reports/$(date +%Y-%m-%d)-$(uname -s | tr '[:upper:]' '[:lower:]')"
status=0
cd "$research"
for suite in detectors doubleAgent; do
  HERO_STEALTH_SCORE=1 NODE_ENV=test ULX_DATA_DIR=.data-test NODE_OPTIONS=--max-old-space-size=4096 \
    HERO_STEALTH_SCORE_REPORTS="$reports" DA_PROFILES_DATA_DIR="$profiles" \
    pnpm exec vitest run "stealth-score/test/$suite.test.js" --testTimeout=120000 || status=1
done

echo
for file in summary.txt doubleagent-summary.txt; do
  [ -f "$reports/$file" ] && cat "$reports/$file" && echo
done
echo "Full reports (keep them local): $reports"
exit $status
