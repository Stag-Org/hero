#!/usr/bin/env bash
# Runs DoubleAgent in the foreground on the server (instead of under pm2) until this script exits.
set -euo pipefail

SERVER_PEM="${DA_SSH_KEY:-$HOME/.ssh/id_da_server}"
: "${REMOTE:?Set REMOTE to the DoubleAgent server address (stored as the DA_SERVER repository secret)}"
PID_FILE=".double-agent-run-$(openssl rand -hex 12).pid"

# Stops only the process group this script started, not every node process on the server (pm2 is one) (#231)
cleanupOnExit() {
  printf "\n\nClosing DoubleAgent..."
  ssh -i "$SERVER_PEM" "root@$REMOTE" /bin/bash <<EOF || { echo 'Remote cleanup failed, check pm2 status da' >&2; return 1; }
  if [ -f "$PID_FILE" ]; then
    pid="\$(cat "$PID_FILE")"
    if [[ "\$pid" =~ ^[1-9][0-9]*$ ]]; then kill -- -"\$pid" 2>/dev/null || true; fi
    rm -f "$PID_FILE"
  fi
  if [ -f "$PID_FILE.restore" ]; then
    source "\$HOME/.nvm/nvm.sh"
    pm2 start da && rm -f "$PID_FILE.restore"
  fi
EOF
  printf "done!\n\n"
}

trap cleanupOnExit EXIT

echo "-- REMOTE SCRIPT ---------------------------------------------------------------"
ssh -i "$SERVER_PEM" "root@$REMOTE" /bin/bash << EOF
  set -e
  cd double-agent
  source "\$HOME/.nvm/nvm.sh"
  # the pm2 copy holds the same ports
  if pm2 pid da | grep -Eq '^[1-9][0-9]*$'; then
    touch "\$HOME/$PID_FILE.restore"
    pm2 stop da
  fi
  pnpm install --frozen-lockfile
  setsid pnpm run prod &
  echo \$! > "\$HOME/$PID_FILE"
  wait \$!
EOF
