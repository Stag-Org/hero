#!/usr/bin/env bash
# Checks docker/hero-service.sh with a service image, through a registry on this machine, so downloading and
# updating are checked too. Use a private copy of the CLI with an invocation-specific container.
#
#   docker/check-cli.sh <image>
set -euo pipefail

built="${1:?usage: docker/check-cli.sh <image>}"
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
work="$(mktemp -d)"
suffix="$(basename "$work" | tr '[:upper:]' '[:lower:]')"
service="hero-check-$suffix"
registry="$service-registry"
registry_id=
cleanup() {
  local cid
  cid="$(docker inspect --format '{{.Id}}' "$service" 2>/dev/null || true)"
  if [ -n "$cid" ] && [ "$(docker inspect --format '{{index .Config.Labels "hero.check"}}' "$cid" 2>/dev/null || true)" = "$suffix" ]; then
    docker rm -f "$cid" >/dev/null 2>&1 || true
  fi
  if [ -n "$registry_id" ]; then docker rm -f "$registry_id" >/dev/null 2>&1 || true; fi
  rm -rf "$work"
}
trap cleanup EXIT

fail() {
  echo "FAILED: $1" >&2
  docker logs --tail 20 "$service" >&2 2> /dev/null || true
  exit 1
}

# has <text> <output>
has() { grep -qF -- "$1" <<< "$2" || fail "expected '$1' in: $2"; }

registry_id="$(docker run -d --name "$registry" -p 127.0.0.1::5000 registry:3)"
address="$(docker port "$registry_id" 5000/tcp)"
export HERO_CORE_IMAGE="$address/hero-core-service:latest"
for _ in $(seq 30); do
  if curl -fs "http://$address/v2/" > /dev/null; then break; fi
  sleep 1
done
docker tag "$built" "$HERO_CORE_IMAGE"
docker push -q "$HERO_CORE_IMAGE"
docker image rm "$HERO_CORE_IMAGE" > /dev/null

sed -e "s/^name=hero-core$/name=$service/" -e "s/docker run -d /docker run -d --label hero.check=$suffix /" "$here/hero-service.sh" > "$work/check.sh"
grep -qx "name=$service" "$work/check.sh" || fail 'could not isolate service name'
grep -q -- "--label hero.check=$suffix " "$work/check.sh" || fail 'missing ownership label'
bash "$work/check.sh" install "$work/bin" > /dev/null
"$work/bin/hero-service" install "$work/bin" > /dev/null
echo 'not ours' > "$work/hero-service"
if "$here/hero-service.sh" install "$work" 2> /dev/null; then fail "install replaced another file"; fi
PATH="$work/bin:$PATH"
has 'Usage: hero-service' "$(hero-service)"
if hero-service nonsense > /dev/null 2>&1; then fail "it accepts an unknown command"; fi
if hero-service status > /dev/null; then fail "status succeeds without a container"; fi
if hero-service run true 2> /dev/null; then fail "run works without a container"; fi
echo "ok: install, help and errors"

# Supply a concrete host port so Docker preserves it when the service restarts.
port="$(python3 -c 'import socket; sock=socket.socket(); sock.bind(("127.0.0.1",0)); print(sock.getsockname()[1])')"
startup="$(HERO_CORE_PORT="$port" hero-service start)"
has "is ready on localhost:$port" "$startup"
has "running (healthy) on localhost:$port" "$(hero-service status)"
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

container="$(docker inspect --format '{{.Id}}' "$service")"
has 'This is the newest image.' "$(hero-service version)"
has 'Already on the newest image.' "$(hero-service update)"
[ "$container" = "$(docker inspect --format '{{.Id}}' "$service")" ] || fail "update replaced a current container"
printf 'FROM %s\nLABEL check=newer\n' "$built" | docker build -q -t "$HERO_CORE_IMAGE" - > /dev/null
docker push -q "$HERO_CORE_IMAGE" > /dev/null
has 'The registry manifest changed.' "$(hero-service version)"
has "is ready on localhost:$port" "$(hero-service update)"
[ "$(docker inspect --format '{{index .Config.Labels "check"}}' "$service")" = newer ] || fail "update kept the old image"
[ "$before" = "$(hero-service env)" ] || fail "update changed the address or token"
echo "ok: version and update"

if hero-service remove < /dev/null 2> /dev/null; then fail "remove doesn't ask"; fi
hero-service remove --yes > /dev/null
if docker container inspect "$service" > /dev/null 2>&1; then fail "remove left the container"; fi
echo "ok: remove"
