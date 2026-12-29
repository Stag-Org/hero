#!/usr/bin/env bash
# Runs the published Hero Core service image on this machine (#153). See docker/README.md.
#
#   docker/hero-core.sh [start]   start it (pulling the image the first time), wait until it's ready, open a test page
#   docker/hero-core.sh env       print the variables clients need: eval "$(docker/hero-core.sh env)"
#   docker/hero-core.sh status    say whether it runs
#   docker/hero-core.sh logs      follow its logs
#   docker/hero-core.sh stop      stop it; start brings it back with the same token
#   docker/hero-core.sh update    pull the newest image and restart on it, with the same token
#   docker/hero-core.sh remove    stop it and delete the container, and its token with it
#
# When it creates the container it reads:
#   HERO_CORE_AUTH_TOKEN  the token clients must send (default: a new random one)
#   HERO_CORE_PORT        the port on this machine, reachable from this machine only (default 1818)
#   HERO_CORE_IMAGE       the image (default ghcr.io/stag-org/hero-core-service:latest)
set -euo pipefail

name=hero-core
image="${HERO_CORE_IMAGE:-ghcr.io/stag-org/hero-core-service:latest}"

# Docker Desktop's own copy, when its command line tools aren't on the PATH
if ! command -v docker > /dev/null && [ -x /Applications/Docker.app/Contents/Resources/bin/docker ]; then
  PATH="$PATH:/Applications/Docker.app/Contents/Resources/bin"
fi

fail() {
  echo "$1" >&2
  exit 1
}

# running, exited, created... or nothing when there is no container
state() { docker container inspect --format '{{.State.Status}}' "$name" 2> /dev/null || true; }
health() { docker container inspect --format '{{.State.Health.Status}}' "$name"; }
token() {
  docker container inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$name" |
    sed -n 's/^HERO_CORE_AUTH_TOKEN=//p'
}
port() {
  docker container inspect \
    --format '{{(index (index .HostConfig.PortBindings "1818/tcp") 0).HostPort}}' "$name"
}

require_container() { [ -n "$(state)" ] || fail "There is no $name container. Start it with: $0 start"; }

pull() {
  if docker pull "$image"; then return 0; fi
  # the image is visible only inside Stag-Org
  command -v gh > /dev/null ||
    fail "Can't pull $image. Log in with a GitHub token that has read:packages: docker login ghcr.io"
  echo "Logging in to ghcr.io with the GitHub CLI's token, then trying again."
  gh auth token | docker login ghcr.io --username "$(gh api user --jq .login)" --password-stdin
  docker pull "$image"
}

# create <token> <port>
create() {
  # -e with only a name takes the value from the environment, so the token isn't in the process list
  HERO_CORE_AUTH_TOKEN="$1" docker run -d --name "$name" --init --shm-size=2g \
    -p "127.0.0.1:$2:1818" -e HERO_CORE_AUTH_TOKEN "$image" > /dev/null
}

wait_until_healthy() {
  echo "Waiting for Hero Core..."
  for _ in $(seq 90); do
    [ "$(state)" = running ] || break
    if [ "$(health)" = healthy ]; then return 0; fi
    sleep 1
  done
  docker logs --tail 20 "$name" >&2
  fail "Hero Core didn't become ready (container: $(state)). Its last log lines are above."
}

# A client in the container opens a page it serves itself, so this needs no internet
test_page() {
  docker exec -i -e HERO_CORE_HOST=127.0.0.1:1818 "$name" node - <<'JS' || fail "Hero Core runs, but the test page failed."
const { default: Hero } = require('@stag-org/hero');
const page = require('node:http').createServer((_, res) => {
  res.writeHead(200, { 'content-type': 'text/html' });
  res.end('<!doctype html><title>Hero Core works</title>');
});
page.listen(0, '127.0.0.1', async () => {
  try {
    const hero = new Hero();
    await hero.goto(`http://127.0.0.1:${page.address().port}/`);
    const title = await hero.document.title;
    await hero.close();
    if (title !== 'Hero Core works') throw new Error(`Read the wrong title: ${title}`);
    process.exit(0);
  } catch (error) {
    console.error(error);
    process.exit(1);
  }
});
JS
}

ready() {
  wait_until_healthy
  test_page
  echo "Hero Core is ready on localhost:$(port): a client opened a test page."
  echo "In each terminal you run scripts from:  eval \"\$($0 env)\""
}

start() {
  case "$(state)" in
    running) ;;
    '')
      docker image inspect "$image" > /dev/null 2>&1 || pull
      create "${HERO_CORE_AUTH_TOKEN:-$(openssl rand -hex 32)}" "${HERO_CORE_PORT:-1818}"
      ;;
    *) docker start "$name" > /dev/null ;;
  esac
  ready
}

update() {
  require_container
  local old_token old_port
  old_token="$(token)"
  old_port="$(port)"
  # first, so a failed pull leaves the running service alone
  pull
  docker stop "$name" > /dev/null
  docker rm "$name" > /dev/null
  create "$old_token" "$old_port"
  ready
}

command -v docker > /dev/null || fail "Docker isn't installed, or isn't on the PATH."
docker version > /dev/null 2>&1 || fail "Docker isn't running."

case "${1:-start}" in
  start) start ;;
  env)
    require_container
    printf "export HERO_CORE_HOST='localhost:%s'\nexport HERO_CORE_AUTH_TOKEN='%s'\n" "$(port)" "$(token)"
    ;;
  status)
    if [ "$(state)" = running ]; then
      echo "running ($(health)) on localhost:$(port)"
    else
      echo "not running"
      exit 1
    fi
    ;;
  logs)
    require_container
    docker logs -f "$name"
    ;;
  stop)
    require_container
    docker stop "$name" > /dev/null
    echo "Stopped."
    ;;
  update) update ;;
  remove)
    require_container
    docker stop "$name" > /dev/null
    docker rm "$name" > /dev/null
    echo "Removed."
    ;;
  *) fail "Unknown command '$1'. Use start, env, status, logs, stop, update or remove." ;;
esac
