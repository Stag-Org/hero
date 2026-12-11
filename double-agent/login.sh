#!/usr/bin/env bash

SERVER_PEM="${DA_SSH_KEY:-$HOME/.ssh/id_da_server}"
: "${REMOTE:?Set REMOTE to the DoubleAgent server address (the DA_SERVER repository variable)}"

ssh -i "$SERVER_PEM" "root@$REMOTE"
