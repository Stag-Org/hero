#!/usr/bin/env bash
# hero-service: runs the Hero Core service on this machine, in Docker (#153).
# See docs/advanced-concepts/docker-service.md, or: hero-service help
set -euo pipefail

name=hero-core
image="${HERO_CORE_IMAGE:-ghcr.io/stag-org/hero-core-service:latest}"

# How to call this again, for messages
self="$0"
if [ "$(command -v hero-service || true)" = "$0" ]; then self=hero-service; fi

usage() {
  cat <<TEXT
Runs the Hero Core service on this machine, in Docker.

Usage: $self <command>

  start            Start it (downloads the image the first time) and test it
  stop             Stop it; start brings it back with the same token
  restart          Stop it and start it again
  status           Say whether it runs, on which port, and how many sessions are open
  test             Open a test page

  run <command>    Run a command that connects to it, for example: $self run node my-script.js
  env              Print the variables scripts need: eval "\$($self env)"
  logs             Follow its logs; options go to docker logs, for example: $self logs --tail 50

  version          Show the Hero version and whether the registry manifest changed
  update           Move to the newest image, keeping the token; deletes recorded sessions
  remove [--yes]   Delete the container, its token and its recorded sessions

  install [folder] Copy this command to a folder on your PATH (default ~/.local/bin)
  help             Show this

Read when it creates the container:
  HERO_CORE_AUTH_TOKEN  Token that clients must send, 32 characters or more (default: a random one)
  HERO_CORE_PORT        Port on this machine (default 1818)
  HERO_CORE_IMAGE       Image to run (default ghcr.io/stag-org/hero-core-service:latest)
TEXT
}

fail() {
  echo "$1" >&2
  exit 1
}

need_docker() {
  # Docker Desktop's own copy, when its command line tools aren't on the PATH
  if ! command -v docker > /dev/null && [ -x /Applications/Docker.app/Contents/Resources/bin/docker ]; then
    PATH="$PATH:/Applications/Docker.app/Contents/Resources/bin"
  fi
  command -v docker > /dev/null || fail "Docker isn't installed, or isn't on the PATH."
  docker version > /dev/null || fail "Docker version check failed. Check the Docker diagnostic above."
}

# running, exited, created... or nothing when there is no container
state() { docker container inspect --format '{{.State.Status}}' "$name" 2> /dev/null || true; }
health() { docker container inspect --format '{{.State.Health.Status}}' "$name"; }
image_id() { docker container inspect --format '{{.Image}}' "$name"; }
token() {
  docker container inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$name" |
    sed -n 's/^HERO_CORE_AUTH_TOKEN=//p'
}
container_port() {
  local value
  value="$(docker container inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$name" |
    sed -n 's/^HERO_CORE_PORT=//p')"
  value="${value:-1818}"
  [[ "$value" =~ ^[0-9]+$ ]] || fail "Invalid container port."
  printf '%s' "$value"
}
port() {
  local inner
  inner="$(container_port)"
  docker container inspect \
    --format "{{(index (index .HostConfig.PortBindings \"$inner/tcp\") 0).HostPort}}" "$name"
}
hero_version() {
  docker exec "$name" node -p 'require("/home/hero/app/node_modules/@stag-org/hero-core/package.json").version'
}

need_container() { [ -n "$(state)" ] || fail "The service isn't set up yet. Start it with: $self start"; }
need_running() { [ "$(state)" = running ] || fail "The service isn't running. Start it with: $self start"; }

pull() {
  if docker pull "$image"; then return 0; fi
  # the published image is visible only inside Stag-Org
  case "$image" in ghcr.io/*) ;; *) fail "Can't pull $image." ;; esac
  command -v gh > /dev/null ||
    fail "Can't pull $image. Log in with a GitHub token that has read:packages: docker login ghcr.io"
  echo "Logging in to ghcr.io with the GitHub CLI's token, then trying again."
  gh auth token | docker login ghcr.io --username "$(gh api user --jq .login)" --password-stdin
  docker pull "$image" ||
    fail "Can't pull $image. The GitHub CLI's token may lack read:packages: gh auth refresh --scopes read:packages"
}

# create <token> <published port> <container port> [docker run options...]
create() {
  # -e with only a name takes the value from the environment, so the token isn't in the process list
  HERO_CORE_AUTH_TOKEN="$1" docker run -d "${@:4}" --name "$name" --init --shm-size=2g \
    -p "127.0.0.1:$2:$3" -e "HERO_CORE_PORT=$3" -e HERO_CORE_AUTH_TOKEN "$image" > /dev/null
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
  local inner
  inner="$(container_port)"
  docker exec -i -e "HERO_CORE_HOST=127.0.0.1:$inner" "$name" node - <<'JS' || fail "Hero Core runs, but the test page failed."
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
  echo "A client opened a test page."
}

ready() {
  wait_until_healthy
  test_page
  echo "Hero $(hero_version) is ready on localhost:$(port)."
  echo "Run a script with:  $self run node my-script.js"
}

start() {
  case "$(state)" in
    running) ;;
    '')
      docker image inspect "$image" > /dev/null 2>&1 || pull
      local secret
      secret="${HERO_CORE_AUTH_TOKEN:-}"
      if [ -z "$secret" ]; then
        secret="$(openssl rand -hex 32)" || fail "Token generation failed. Install openssl or set HERO_CORE_AUTH_TOKEN."
        [ -n "$secret" ] || fail "Token generation returned an empty value."
      fi
      create "$secret" "${HERO_CORE_PORT:-1818}" 1818
      ;;
    *) docker start "$name" > /dev/null ;;
  esac
  ready
}

stop() {
  need_container
  docker stop "$name" > /dev/null
  echo "Stopped."
}

status() {
  if [ "$(state)" != running ]; then
    if [ -n "$(state)" ]; then echo "stopped"; else echo "not set up"; fi
    exit 1
  fi
  local sessions started
  started="$(docker container inspect --format '{{.State.StartedAt}}' "$name")"
  # from the last line Core logs each minute
  sessions="$(docker logs --since "$started" "$name" 2>&1 | sed -n 's/.*"event":"stats".*"activeSessions":\([0-9]*\).*/\1/p' | tail -1)"
  echo "running ($(health)) on localhost:$(port)${sessions:+, $sessions open sessions (counted every minute)}"
}

show_version() {
  need_running
  echo "Hero $(hero_version)"
  local newest
  newest="$(docker buildx imagetools inspect "$image" --format '{{.Manifest.Digest}}' 2> /dev/null)" || {
    echo "Can't look up $image to see whether it's the newest."
    return 0
  }
  if grep -qF "@$newest" <<< "$(docker image inspect --format '{{json .RepoDigests}}' "$(image_id)")"; then
    echo "This is the newest image."
  else
    echo "The registry manifest changed. It may affect another platform only. Run $self update to compare and apply the image for this platform."
  fi
}

update() (
  need_container
  local old_image old_token old_port old_container_port
  old_image="$(image_id)"
  old_token="$(token)"
  old_port="$(port)"
  old_container_port="$(container_port)"
  # first, so a failed pull leaves the running service alone
  pull
  if [ "$old_image" = "$(docker image inspect --format '{{.Id}}' "$image")" ]; then
    echo "Already on the newest image."
    return 0
  fi
  local saved="$name-previous-$$" was state_dir
  was="$(state)"
  state_dir="$(mktemp -d)"
  # shellcheck disable=SC2329 # invoked by the EXIT trap
  rollback() {
    local status=$?
    trap - EXIT
    if [ -s "$state_dir/cid" ]; then
      docker rm -f "$(cat "$state_dir/cid")" > /dev/null ||
        echo "Failed to remove the replacement. The previous container is $saved." >&2
    fi
    rm -f "$state_dir/cid"
    rmdir "$state_dir"
    if docker rename "$saved" "$name"; then
      if [ "$was" = running ]; then docker start "$name" > /dev/null; fi
    else
      echo "Could not restore $name. The previous container is $saved." >&2
    fi
    exit "$status"
  }
  # Keep the exact container, including its writable layer, until both checks pass.
  docker rename "$name" "$saved" || { rmdir "$state_dir"; return 1; }
  trap rollback EXIT
  if [ "$was" = running ]; then docker stop "$saved" > /dev/null; fi
  create "$old_token" "$old_port" "$old_container_port" --cidfile "$state_dir/cid"
  ready
  trap - EXIT
  rm -f "$state_dir/cid"
  rmdir "$state_dir"
  docker rm "$saved" > /dev/null
  echo "The previous image is still on disk. To delete it:  docker image rm $old_image"
)

remove() {
  need_container
  if [ "${1:-}" != --yes ]; then
    [ -t 0 ] || fail "This deletes the container, its token and its recorded sessions. To confirm: $self remove --yes"
    local answer
    read -r -p "Delete the container, its token and its recorded sessions? [y/N] " answer
    case "$answer" in y | Y | yes) ;; *) fail "Nothing was deleted." ;; esac
  fi
  docker stop "$name" > /dev/null
  docker rm "$name" > /dev/null
  echo "Removed. The image is still on disk: $image"
}

install_command() {
  local folder="${1:-$HOME/.local/bin}"
  local target="$folder/hero-service"
  # its second line says what it is
  if [ -e "$target" ] && ! grep -q '^# hero-service: ' <<< "$(sed -n 2p "$target")"; then
    fail "$target is something else, so it was left alone."
  fi
  mkdir -p "$folder"
  # a new file moved into place: this may be the installed copy, still running
  cp "$0" "$target.new"
  chmod 755 "$target.new"
  mv "$target.new" "$target"
  echo "Installed $target"
  case ":$PATH:" in
    *":$folder:"*) ;;
    *) echo "$folder isn't on your PATH. Add it in your shell's profile: export PATH=\"$folder:\$PATH\"" ;;
  esac
}

command="${1:-help}"
if [ $# -gt 0 ]; then shift; fi

case "$command" in
  help | -h | --help) usage && exit ;;
  install)
    install_command "$@"
    exit 0
    ;;
  start | stop | restart | status | test | run | env | logs | version | update | remove) need_docker ;;
  *)
    echo "Unknown command: $command" >&2
    usage >&2
    exit 1
    ;;
esac

case "$command" in
  start) start ;;
  stop) stop ;;
  restart)
    stop
    start
    ;;
  status) status ;;
  test)
    need_running
    test_page
    ;;
  run)
    [ $# -gt 0 ] || fail "Say what to run, for example: $self run node my-script.js"
    need_running
    HERO_CORE_HOST="localhost:$(port)"
    HERO_CORE_AUTH_TOKEN="$(token)"
    export HERO_CORE_HOST HERO_CORE_AUTH_TOKEN
    exec "$@"
    ;;
  env)
    need_container
    printf "export HERO_CORE_HOST='localhost:%s'\nexport HERO_CORE_AUTH_TOKEN=%q\n" "$(port)" "$(token)"
    ;;
  logs)
    need_container
    if [ $# -eq 0 ]; then set -- -f; fi
    docker logs "$@" "$name"
    ;;
  version) show_version ;;
  update) update ;;
  remove) remove "$@" ;;
esac
