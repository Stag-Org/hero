#!/usr/bin/env bash
# Stops at the first failed step (#231): a failed rsync or build must not restart the old code as if deployed.
set -euo pipefail

CURRENT_DIR=$( cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P )
cd "$CURRENT_DIR"
SERVER_PEM="${DA_SSH_KEY:-$HOME/.ssh/id_da_server}"
: "${REMOTE:?Set REMOTE to the DoubleAgent server address (stored as the DA_SERVER repository secret)}"

# --delete: a file removed here is removed on the server too (#254). What .rsyncignore lists (.env, installed
# packages, collected data) is never deleted there.
rsync -avzhm -e "ssh -i $SERVER_PEM" --delete --exclude-from '.rsyncignore' . "root@$REMOTE:~/double-agent"

echo "-- REMOTE SCRIPT ---------------------------------------------------------------"
ssh -i "$SERVER_PEM" "root@$REMOTE" /bin/bash << EOF
  set -e
  cd double-agent
  source "\$HOME/.nvm/nvm.sh"
  pm2 ls
  rm -rf /tmp/double-agent-download-data/
  pnpm install --frozen-lockfile
  pnpm run build
  if pm2 describe da > /dev/null 2>&1; then pm2 delete da; fi
  pm2 start "pnpm run prod" --time --name=da
  pm2 save
  pm2 logs da --format --lines=100
EOF
