#!/usr/bin/env bash
# Exercise rollback without pulling an image or touching an installed service.
set -euo pipefail
cli="$(dirname "$0")/hero-service.sh"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
echo occupied > "$work/file"
if "$cli" install "$work/file/bin" > "$work/out" 2>&1 || grep -q Installed "$work/out"; then
  echo "Installation did not propagate a directory failure" >&2
  exit 1
fi

export calls="$work/calls"
cat > "$work/docker" <<'DOCKER'
#!/usr/bin/env bash
set -eu
echo "$*" >> "$calls"
case "$1" in
  container)
    case "$4" in
      *State.Status*) echo "$previous" ;;
      *Config.Env*) echo HERO_CORE_AUTH_TOKEN=test ;;
      *HostPort*) echo 1818 ;;
      *Image*) echo original ;;
      *Health*) echo healthy ;;
    esac ;;
  image) echo replacement ;;
  run)
    if [ "$failure" = create ]; then exit 1; fi
    while [ "$1" != --cidfile ]; do shift; done
    echo candidate > "$2" ;;
  exec) if [ "$failure" = page ]; then exit 1; fi ;;
esac
DOCKER
chmod +x "$work/docker"
export PATH="$work:$PATH"
export failure previous
for previous in running exited; do
  for failure in create page; do
    : > "$calls"
    if "$cli" update > "$work/out" 2>&1; then echo "Unexpected update success" >&2; exit 1; fi
    grep -Eq '^rename hero-core-previous-[0-9]+ hero-core$' "$calls"
    if [ "$previous" = running ]; then grep -qx 'start hero-core' "$calls"; else ! grep -q '^start ' "$calls" || exit 1; fi
    if [ "$failure" = page ] && [ "$previous" = running ]; then grep -qx 'rm -f candidate' "$calls"; fi
    if grep -q '^rm .*previous' "$calls"; then exit 1; fi
  done
done
