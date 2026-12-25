#!/usr/bin/env bash
#
# Runs a chromedriver that matches this machine's Google Chrome, so profile:self-hosted can drive it.
# macOS and Linux. (Windows: start-chromedriver.ps1.)
#
#   ./start-chromedriver.sh                 # only this machine can connect (the Mac running the profiler itself)
#   ./start-chromedriver.sh 198.51.100.4    # also allow that IP (the machine running the profiler)
#
# Leave it running while the profiler works; Ctrl-C stops it. It downloads chromedriver from Google's
# Chrome for Testing site into ~/.cache/da-chromedriver/<version>/.

set -euo pipefail
PORT="${PORT:-9515}"
ALLOWED_IPS="${1:-}"

case "$(uname -s)" in
  Darwin)
    CHROME="${CHROME_BINARY:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
    if [[ "$(uname -m)" == arm64 ]]; then PLATFORM=mac-arm64; else PLATFORM=mac-x64; fi
    ;;
  Linux)
    CHROME="${CHROME_BINARY:-$(command -v google-chrome || command -v google-chrome-stable || true)}"
    PLATFORM=linux64
    ;;
  *) echo "Unsupported OS: $(uname -s)" >&2; exit 1 ;;
esac

[[ -x "$CHROME" ]] || { echo "Google Chrome not found. Install it, or set CHROME_BINARY." >&2; exit 1; }
VERSION="$("$CHROME" --version | grep -oE '[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+')"
echo "Google Chrome $VERSION"

DIR="$HOME/.cache/da-chromedriver/$VERSION"
DRIVER="$DIR/chromedriver-$PLATFORM/chromedriver"
if [[ ! -x "$DRIVER" ]]; then
  mkdir -p "$DIR"
  URL="https://storage.googleapis.com/chrome-for-testing-public/$VERSION/$PLATFORM/chromedriver-$PLATFORM.zip"
  if ! curl -fsSL -o "$DIR/chromedriver.zip" "$URL"; then
    # No driver for this exact version: take the newest for the same build (e.g. 159.0.7801)
    BUILD="${VERSION%.*}"
    LATEST="$(curl -fsSL https://googlechromelabs.github.io/chrome-for-testing/latest-patch-versions-per-build.json |
      grep -oE "\"$BUILD\":\\{[^}]*\\}" | grep -oE '"version":"[0-9.]+"' | grep -oE '[0-9.]+[0-9]' || true)"
    [[ -n "$LATEST" ]] || { echo "No chromedriver found for Chrome $VERSION" >&2; exit 1; }
    echo "Using chromedriver $LATEST"
    curl -fsSL -o "$DIR/chromedriver.zip" \
      "https://storage.googleapis.com/chrome-for-testing-public/$LATEST/$PLATFORM/chromedriver-$PLATFORM.zip"
  fi
  (cd "$DIR" && unzip -oq chromedriver.zip && rm chromedriver.zip)
  chmod +x "$DRIVER"
fi

ARGS=(--port="$PORT")
if [[ -n "$ALLOWED_IPS" ]]; then ARGS+=(--allowed-ips="$ALLOWED_IPS" --allowed-origins='*'); fi
echo "chromedriver on port $PORT; allowed: localhost${ALLOWED_IPS:+, $ALLOWED_IPS}"
exec "$DRIVER" "${ARGS[@]}"
