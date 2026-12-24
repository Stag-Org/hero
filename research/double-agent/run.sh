#!/usr/bin/env bash
# Runs DoubleAgent in the foreground on the server (instead of under pm2) until this script exits.
set -euo pipefail

SERVER_PEM="${DA_SSH_KEY:-$HOME/.ssh/id_da_server}"
: "${REMOTE:?Set REMOTE to the DoubleAgent server address (stored as the DA_SERVER repository secret)}"
PID_FILE=/tmp/double-agent-run.pid

# Stops only the process group this script started, not every node process on the server (pm2 is one) (#231)
cleanupOnExit() {
  printf "\n\nClosing DoubleAgent..."
  ssh -i "$SERVER_PEM" "root@$REMOTE" \
    "[ -f $PID_FILE ] && kill -- -\$(cat $PID_FILE) 2> /dev/null; rm -f $PID_FILE" || true
  printf "done!\n\n"
}

trap cleanupOnExit EXIT

echo "-- REMOTE SCRIPT ---------------------------------------------------------------"
ssh -i "$SERVER_PEM" "root@$REMOTE" /bin/bash << EOF
  set -e
  cd double-agent
  source "\$HOME/.nvm/nvm.sh"
  # the pm2 copy holds the same ports
  pm2 stop da &> /dev/null || true
  pnpm install --frozen-lockfile
  setsid pnpm run prod &
  echo \$! > $PID_FILE
  wait \$!
EOF
