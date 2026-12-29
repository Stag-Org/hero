#!/usr/bin/env bash
# Checks docker/hero-service.sh with a service image, through a registry on this machine, so downloading and
# updating are checked too. For CI: it uses the container name hero-core, and refuses to start if there is one.
#
#   docker/check-cli.sh <image>
set -euo pipefail

built="${1:?usage: docker/check-cli.sh <image>}"
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
work="$(mktemp -d)"
registry=hero-service-check-registry

if docker container inspect hero-core > /dev/null 2>&1; then
  echo "There is a hero-core container on this machine; this check would replace it." >&2
  exit 1
fi

cleanup() {
  docker rm -f hero-core "$registry" > /dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT

fail() {
  echo "FAILED: $1" >&2
  docker logs --tail 20 hero-core >&2 2> /dev/null || true
  exit 1
}

# has <text> <output>
has() { grep -qF -- "$1" <<< "$2" || fail "expected '$1' in: $2"; }

docker run -d --name "$registry" -p 127.0.0.1:5000:5000 registry:3 > /dev/null
export HERO_CORE_IMAGE=localhost:5000/hero-core-service:latest
for _ in $(seq 30); do
  if curl -fs http://localhost:5000/v2/ > /dev/null; then break; fi
  sleep 1
done
docker tag "$built" "$HERO_CORE_IMAGE"
docker push -q "$HERO_CORE_IMAGE"
docker image rm "$HERO_CORE_IMAGE" > /dev/null

"$here/hero-service.sh" install "$work/bin" > /dev/null
"$work/bin/hero-service" install "$work/bin" > /dev/null
echo 'not ours' > "$work/hero-service"
if "$here/hero-service.sh" install "$work" 2> /dev/null; then fail "install replaced another file"; fi
PATH="$work/bin:$PATH"
has 'Usage: hero-service' "$(hero-service)"
if hero-service nonsense > /dev/null 2>&1; then fail "it accepts an unknown command"; fi
if hero-service status > /dev/null; then fail "status succeeds without a container"; fi
if hero-service run true 2> /dev/null; then fail "run works without a container"; fi
echo "ok: install, help and errors"

has 'is ready on localhost:1919' "$(HERO_CORE_PORT=1919 hero-service start)"
has 'running (healthy) on localhost:1919' "$(hero-service status)"
has '"event":"started"' "$(hero-service logs --tail 100)"
has 'A client opened a test page.' "$(hero-service test)"
echo "ok: start (with a download), status, logs and test"

before="$(hero-service env)"
# 101 is an accepted WebSocket: run gives a command the address and token the server takes
# shellcheck disable=SC2016 # expands in the command run starts
code="$(hero-service run bash -c 'curl -s -o /dev/null -w "%{http_code}" --max-time 3 \
  -H "Authorization: Bearer $HERO_CORE_AUTH_TOKEN" -H "Connection: Upgrade" -H "Upgrade: websocket" \
  -H "Sec-WebSocket-Version: 13" -H "Sec-WebSocket-Key: aGVyby1jb3JlLWNoZWNrIQ==" "http://$HERO_CORE_HOST/" || true')"
[ "$code" = 101 ] || fail "a client started by run got $code"
hero-service stop > /dev/null
[ "$(hero-service status || true)" = stopped ] || fail "status after stop: $(hero-service status || true)"
hero-service start > /dev/null
hero-service restart > /dev/null
[ "$before" = "$(hero-service env)" ] || fail "a restart changed the address or token"
echo "ok: run, env, stop and restart"

container="$(docker inspect --format '{{.Id}}' hero-core)"
has 'This is the newest image.' "$(hero-service version)"
has 'Already on the newest image.' "$(hero-service update)"
[ "$container" = "$(docker inspect --format '{{.Id}}' hero-core)" ] || fail "update replaced a current container"
printf 'FROM %s\nLABEL check=newer\n' "$built" | docker build -q -t "$HERO_CORE_IMAGE" - > /dev/null
docker push -q "$HERO_CORE_IMAGE" > /dev/null
has 'There is a newer image.' "$(hero-service version)"
has 'is ready on localhost:1919' "$(hero-service update)"
[ "$(docker inspect --format '{{index .Config.Labels "check"}}' hero-core)" = newer ] || fail "update kept the old image"
[ "$before" = "$(hero-service env)" ] || fail "update changed the address or token"
echo "ok: version and update"

if hero-service remove < /dev/null 2> /dev/null; then fail "remove doesn't ask"; fi
hero-service remove --yes > /dev/null
if docker container inspect hero-core > /dev/null 2>&1; then fail "remove left the container"; fi
echo "ok: remove"
