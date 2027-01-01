#!/usr/bin/env bash
# Checks a Hero Core service image (the Dockerfile's "server" target, #153): what it refuses, that a client can use
# it, and that it stops cleanly. Needs Docker and curl, and no internet. Removes the containers it starts.
#
#   docker/check-service.sh <image>
set -euo pipefail

image="${1:?usage: docker/check-service.sh <image>}"
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
name="hero-core-check-$$"
token="$(openssl rand -hex 32)"

cleanup() {
  docker rm -f "$name-server" "$name-client" "$name-exec" > /dev/null 2>&1 || true
  docker network rm "$name" > /dev/null 2>&1 || true
}
trap cleanup EXIT

fail() {
  echo "FAILED: $1" >&2
  for container in "$name-server" "$name-client" "$name-exec"; do
    if docker container inspect "$container" > /dev/null 2>&1; then
      echo "--- $container" >&2
      docker logs "$container" >&2 || true
      if [ "$container" = "$name-exec" ]; then
        docker exec "$container" cat /tmp/server.log >&2 || true
      fi
    fi
  done
  exit 1
}

# until <seconds> <what> <command...>: runs the command every second until it succeeds
until_ok() {
  local seconds="$1" what="$2"
  shift 2
  for _ in $(seq "$seconds"); do
    if "$@"; then return 0; fi
    sleep 1
  done
  fail "$what (waited $seconds s)"
}

is_healthy() { [ "$(docker inspect --format '{{.State.Health.Status}}' "$name-server")" = healthy ]; }

# start_client <Core's container> <hold: 0 or 1>
start_client() {
  docker rm -f "$name-client" > /dev/null 2>&1 || true
  docker run -d --name "$name-client" --init --network "$name" \
    -v "$here/check-client.js:/home/hero/app/check-client.js:ro" \
    -e HERO_CORE_HOST="$1:1818" -e HERO_CORE_AUTH_TOKEN="$token" \
    -e CHECK_PAGE_HOST="$name-client" -e CHECK_HOLD="$2" \
    "$image" node check-client.js > /dev/null
}

page_read() { grep -qx page-read <<< "$(docker logs "$name-client" 2>&1)"; }

client_exited() { [ "$(docker inspect --format '{{.State.Running}}' "$name-client")" = false ]; }

page_read_or_exited() { page_read || client_exited; }

# the status CoreServer answers a request on the published port with; further arguments go to curl
status() { curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$@" "http://$address/" || true; }

# browser_processes <container>: its Chrome and Xvfb processes (the image has no ps)
browser_processes() {
  # shellcheck disable=SC2016 # expands in the container
  docker exec "$1" sh -c '
    for dir in /proc/[0-9]*; do
      exe="$(tr "\0" "\n" < "$dir/cmdline" 2> /dev/null | head -1)"
      case "${exe##*/}" in chrome* | Xvfb) echo "${dir#/proc/} $exe" ;; esac
    done'
}

docker network create "$name" > /dev/null

for bad_token in '' 'too-short'; do
  code=0
  output="$(docker run --rm --init -e HERO_CORE_AUTH_TOKEN="$bad_token" "$image")" || code=$?
  [ "$code" = 1 ] || fail "with the token '$bad_token' it exited with $code, not 1: $output"
  grep -q '"event":"refused-to-start"' <<< "$output" || fail "no refused-to-start line: $output"
done
echo "ok: refuses to start without a token, or with a short one"

docker run -d --name "$name-server" --init --shm-size=2g --network "$name" -p 127.0.0.1::1818 \
  -e HERO_CORE_AUTH_TOKEN="$token" "$image" > /dev/null
until_ok 90 "the server isn't healthy" is_healthy
address="$(docker port "$name-server" 1818/tcp | head -1)"
echo "ok: healthy"

upgrade=(-H 'Connection: Upgrade' -H 'Upgrade: websocket' -H 'Sec-WebSocket-Version: 13'
  -H 'Sec-WebSocket-Key: aGVyby1jb3JlLWNoZWNrIQ==')
code="$(status)"
[ "$code" = 426 ] || fail "plain HTTP got $code, not 426"
code="$(status "${upgrade[@]}")"
[ "$code" = 401 ] || fail "a client without a token got $code, not 401"
code="$(status "${upgrade[@]}" -H 'Authorization: Bearer wrong-token')"
[ "$code" = 401 ] || fail "a client with the wrong token got $code, not 401"
echo "ok: 426 for plain HTTP, 401 without the token or with a wrong one"

start_client "$name-server" 0
# The client logs page-read before closing Hero. Require successful teardown too.
until_ok 120 "the client didn't finish" client_exited
code="$(docker inspect --format '{{.State.ExitCode}}' "$name-client")"
[ "$code" = 0 ] || fail "the client exited with $code"
page_read || fail "the client didn't read the page"
echo "ok: a client reads a page in displayMode virtual"

docker stop --time 30 "$name-server" > /dev/null
code="$(docker inspect --format '{{.State.ExitCode}}' "$name-server")"
[ "$code" = 0 ] || fail "docker stop: it exited with $code, not 0"
grep -q '"event":"stopped"' <<< "$(docker logs "$name-server")" || fail "docker stop: no stopped line"
echo "ok: docker stop ends it with exit code 0"

# A container's processes all end with it, so docker stop can't show a Chrome that Core left behind. Here the server
# isn't the container's main process: the container outlives it.
docker run -d --name "$name-exec" --init --shm-size=2g --network "$name" \
  -e HERO_CORE_AUTH_TOKEN="$token" "$image" sleep infinity > /dev/null
docker exec -d "$name-exec" sh -c 'echo $$ > /tmp/server.pid; exec node server.js > /tmp/server.log 2>&1'
until_ok 60 "the second server didn't start" \
  docker exec "$name-exec" grep -qs '"event":"started"' /tmp/server.log
start_client "$name-exec" 1
until_ok 120 "the second client didn't finish" page_read_or_exited
page_read || fail "the second client didn't read the page"
running="$(browser_processes "$name-exec")"
grep -q chrome <<< "$running" || fail "no Chrome runs during an open session: $running"
grep -q Xvfb <<< "$running" || fail "no Xvfb runs during an open session: $running"
# shellcheck disable=SC2016 # expands in the container
docker exec "$name-exec" sh -c 'kill -TERM "$(cat /tmp/server.pid)"'
until_ok 30 "SIGTERM with a session open: no stopped line" \
  docker exec "$name-exec" grep -qs '"event":"stopped"' /tmp/server.log
sleep 2
left="$(browser_processes "$name-exec")"
[ -z "$left" ] || fail "processes left after SIGTERM: $left"
echo "ok: SIGTERM with a session open leaves no Chrome or Xvfb"
