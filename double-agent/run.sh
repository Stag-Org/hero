#!/usr/bin/env bash

SERVER_PEM="${DA_SSH_KEY:-$HOME/.ssh/id_da_server}"
: "${REMOTE:?Set REMOTE to the DoubleAgent server address (the DA_SERVER repository variable)}"

cleanupOnExit() {
  printf "\n\nClosing node processes..."
  ssh -i "$SERVER_PEM" "root@$REMOTE" "killall node"
  printf "done!\n\n"
}

trap cleanupOnExit EXIT

echo "-- REMOTE SCRIPT ---------------------------------------------------------------"
ssh -i "$SERVER_PEM" "root@$REMOTE" /bin/bash << EOF
  killall node
  cd double-agent
  source "\$HOME/.nvm/nvm.sh"
  pnpm install --frozen-lockfile
  pnpm run prod
EOF
