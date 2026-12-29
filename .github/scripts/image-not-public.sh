#!/usr/bin/env bash
# Fails when anyone can read a ghcr.io image's package without logging in. The Hero Core service image contains
# Stag-Org's private Chrome build, so it must not be public. A package that doesn't exist yet passes.
#
#   image-not-public.sh ghcr.io/<owner>/<name>
set -euo pipefail

repository="${1#ghcr.io/}"
body="$(mktemp)"
trap 'rm -f "$body"' EXIT

# what docker pull does without a login: ask for an anonymous token (refused unless the package is public), and use it
code="$(curl -sS --retry 3 -o "$body" -w '%{http_code}' "https://ghcr.io/token?service=ghcr.io&scope=repository:$repository:pull")"
case "$code" in
  401 | 403) ;;
  200)
    token="$(node -p 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).token' "$body")"
    code="$(curl -sS --retry 3 -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $token" \
      "https://ghcr.io/v2/$repository/tags/list")"
    case "$code" in
      401 | 403 | 404) ;;
      200)
        echo "::error::$1 is public: make the package private or internal to Stag-Org"
        exit 1
        ;;
      *) echo "::error::Can't tell whether $1 is public: its tags answered $code" && exit 1 ;;
    esac
    ;;
  *) echo "::error::Can't tell whether $1 is public: ghcr.io answered $code" && exit 1 ;;
esac
echo "$1 can't be read without a login"
