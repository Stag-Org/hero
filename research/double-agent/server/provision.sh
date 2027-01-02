#!/usr/bin/env bash
#
# Prepares a fresh Ubuntu 24.04 machine to run the DoubleAgent collect server.
# Run it once as root on the server; it is safe to run again (every step checks before it acts).
#
#   scp double-agent/server/provision.sh root@<server>:~ && ssh root@<server>
#   MAIN_DOMAIN=da.example.com CROSS_DOMAIN=da-external.example.net CERT_EMAIL=ops@example.com \
#     CONTROLLER_ALLOW_FROM=203.0.113.4 ./provision.sh
#
# It asks for the GitHub Packages token (read:packages) on the terminal, so the token never lands in
# your shell history. Set NPM_TOKEN instead to run it unattended.
#
# What it does:
#   1. apt packages: build tools (pcap compiles from source), libpcap-dev, tcpdump, rsync, certbot, ufw
#   2. nvm + Node 24 (not 26: the pcap module doesn't compile on it), pnpm and pm2, started by systemd
#   3. ufw: opens 22, 80 (Let's Encrypt), 443, 3001-20000 (plugin servers) and UDP 3478 (STUN). Port 3000
#      (collect-controller) only from the addresses in CONTROLLER_ALLOW_FROM (space or comma separated; `anywhere`
#      opens it to every address, leaving the token as the only check). Unset, it stays closed.
#   4. ~/double-agent/.env with the four host names, the network device pcap listens on, and collect-controller's
#      token (DA_CONTROLLER_TOKEN: kept from an earlier run, else a new random one)
#   5. ~/.npmrc so `pnpm` can install @stag-org packages from GitHub Packages
#   6. Let's Encrypt certificates for <MAIN_DOMAIN> (also covering the sub and cross-site names) and for
#      <TLS_DOMAIN>, plus a renewal hook that restarts the pm2 process `da` so it loads the new certificates.
#      Skipped, with a warning, until all four names resolve to this machine. Run the script again then.
#
# After this, deploy the code with the Rsync workflow (.github/workflows/double-agent-rsync.yml) or deploy.sh.

set -euo pipefail

NODE_MAJOR=24
PNPM_MAJOR=12 # keep in step with "devEngines" in double-agent/package.json; npm installs the matching major
NVM_VERSION=v0.40.3
DA_DIR="$HOME/double-agent"

: "${MAIN_DOMAIN:?Set MAIN_DOMAIN, e.g. da.example.com}"
: "${CROSS_DOMAIN:?Set CROSS_DOMAIN, a name on a different registrable domain, e.g. da-external.example.net}"
SUB_DOMAIN="${SUB_DOMAIN:-sub.$MAIN_DOMAIN}"
TLS_DOMAIN="${TLS_DOMAIN:-tls.$MAIN_DOMAIN}"

log() { printf '\n\033[1m==> %s\033[0m\n' "$*"; }
warn() { printf '\n\033[33mWARNING: %s\033[0m\n' "$*" >&2; }

if [[ $EUID -ne 0 ]]; then
  echo "Run this as root: the TCP plugin captures packets, and the deploy workflow logs in as root." >&2
  exit 1
fi

#### 1. System packages ##############################################################################
log "Installing system packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y build-essential python3 git curl rsync libpcap-dev tcpdump certbot ufw dnsutils openssl

#### 2. Node 24, pnpm, pm2 #############################################################################
log "Installing nvm, Node $NODE_MAJOR, pnpm $PNPM_MAJOR and pm2"
export NVM_DIR="$HOME/.nvm"
if [[ ! -s "$NVM_DIR/nvm.sh" ]]; then
  curl -fsSL "https://raw.githubusercontent.com/nvm-sh/nvm/$NVM_VERSION/install.sh" | bash
fi
# nvm.sh reads unset variables and returns non-zero from some internal checks
set +eu
# shellcheck disable=SC1091
source "$NVM_DIR/nvm.sh"
nvm install "$NODE_MAJOR"
nvm alias default "$NODE_MAJOR"
nvm use default
set -eu
NODE_BIN_DIR="$(dirname "$(command -v node)")"
# Use the Node bin directory also used by non-interactive deployment sessions.
corepack disable pnpm
npm install -g "pnpm@$PNPM_MAJOR" pm2

# Restart `da` after a reboot. The deploy workflow runs `pm2 save` after it starts the process.
pm2 startup systemd -u root --hp "$HOME" >/dev/null

#### 3. Firewall #######################################################################################
log "Opening firewall ports"
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
# the plugin servers the browsers under test load their pages from
ufw allow 3001:20000/tcp
# This host dedicates TCP 3000 to collect-controller. Reconcile both address
# families, including rules saved while ufw is inactive. Never execute ufw output.
previous_rules="$(LC_ALL=C ufw show added)"
while IFS= read -r rule; do
  case "$rule" in
    "ufw allow 3000/tcp"|"ufw allow 3000:20000/tcp")
      ufw delete allow "${rule##* }"
      ;;
    *)
      if [[ $rule =~ ^ufw\ allow\ proto\ tcp\ from\ ([[:xdigit:].:/]+)\ to\ any\ port\ 3000$ ]] ||
         [[ $rule =~ ^ufw\ allow\ from\ ([[:xdigit:].:/]+)\ to\ any\ port\ 3000\ proto\ tcp$ ]]; then
        ufw delete allow from "${BASH_REMATCH[1]}" to any port 3000 proto tcp
      fi
      ;;
  esac
done <<<"$previous_rules"
# collect-controller hands out the test sessions and the profiles. It answers only callers that send its token;
# the firewall also limits who can reach it.
if [[ "${CONTROLLER_ALLOW_FROM:-}" == anywhere ]]; then
  ufw allow 3000/tcp
elif [[ -n "${CONTROLLER_ALLOW_FROM:-}" ]]; then
  for source in ${CONTROLLER_ALLOW_FROM//,/ }; do
    ufw allow from "$source" to any port 3000 proto tcp
  done
else
  warn "Port 3000 (collect-controller) stays closed to other machines. The Profiles, Profile:DOM, DA Check and
DA Server workflows call it from GitHub's runners: set CONTROLLER_ALLOW_FROM and run this again (server/README.md)."
fi
# the WebRTC plugin's STUN server (STUN_PORT)
ufw allow 3478/udp
ufw --force enable
ufw status

#### 4. ~/double-agent/.env ############################################################################
log "Writing $DA_DIR/.env"
mkdir -p "$DA_DIR"
NET_DEVICE="${TCP_NETWORK_DEVICE:-$(ip route show default | awk '{print $5; exit}')}"
# keep the token an earlier run (or the Rsync workflow) wrote, so the callers that have it keep working
CONTROLLER_TOKEN="$(sed -n 's/^DA_CONTROLLER_TOKEN=//p' "$DA_DIR/.env" 2>/dev/null | tail -n1 || true)"
CONTROLLER_TOKEN="${CONTROLLER_TOKEN:-$(openssl rand -hex 32)}"
# the file holds the token: only root reads it
touch "$DA_DIR/.env"
chmod 600 "$DA_DIR/.env"
env_update="$(mktemp "$DA_DIR/.env.XXXXXXXX")"
awk '!/^(MAIN_DOMAIN|SUB_DOMAIN|TLS_DOMAIN|CROSS_DOMAIN|TCP_NETWORK_DEVICE|STUN_PORT|DA_CONTROLLER_TOKEN)=/' "$DA_DIR/.env" > "$env_update"
cat >> "$env_update" <<EOF
MAIN_DOMAIN=$MAIN_DOMAIN
SUB_DOMAIN=$SUB_DOMAIN
TLS_DOMAIN=$TLS_DOMAIN
CROSS_DOMAIN=$CROSS_DOMAIN
TCP_NETWORK_DEVICE=$NET_DEVICE
STUN_PORT=3478
DA_CONTROLLER_TOKEN=$CONTROLLER_TOKEN
EOF
mv "$env_update" "$DA_DIR/.env"
log "Updated server environment"

#### 5. ~/.npmrc #######################################################################################
log "Writing ~/.npmrc for GitHub Packages"
if grep -q '^//npm.pkg.github.com/:_authToken=' "$HOME/.npmrc" 2>/dev/null && [[ -z "${NPM_TOKEN:-}" ]]; then
  echo "$HOME/.npmrc already has a GitHub Packages token; leaving it. Set NPM_TOKEN to replace it."
else
  if [[ -z "${NPM_TOKEN:-}" ]]; then
    read -r -s -p "GitHub token with read:packages for Stag-Org (input hidden): " NPM_TOKEN
    echo
  fi
  touch "$HOME/.npmrc"
  chmod 600 "$HOME/.npmrc"
  sed -i '/^@stag-org:registry=/d; /^\/\/npm.pkg.github.com\/:_authToken=/d' "$HOME/.npmrc"
  {
    echo '@stag-org:registry=https://npm.pkg.github.com'
    echo "//npm.pkg.github.com/:_authToken=$NPM_TOKEN"
  } >>"$HOME/.npmrc"
fi
if pnpm view @stag-org/commons version >/dev/null 2>&1; then
  echo "GitHub Packages OK: @stag-org/commons $(pnpm view @stag-org/commons version)"
else
  warn "The token in ~/.npmrc can't read @stag-org/commons. Deploys will fail until it can."
fi

#### 6. Certificates ###################################################################################
log "Issuing Let's Encrypt certificates"
THIS_IP="$(curl -fsS4 https://api.ipify.org || true)"
dns_ready=1
for name in "$MAIN_DOMAIN" "$SUB_DOMAIN" "$TLS_DOMAIN" "$CROSS_DOMAIN"; do
  resolved="$(dig +short A "$name" | tail -n1)"
  if [[ -z "$resolved" || ( -n "$THIS_IP" && "$resolved" != "$THIS_IP" ) ]]; then
    warn "$name resolves to '${resolved:-nothing}', not this machine (${THIS_IP:-unknown IP})."
    dns_ready=0
  fi
done

if [[ $dns_ready -eq 0 ]]; then
  warn "Skipping certificates. Point the four names at ${THIS_IP:-this machine}, then run this script again."
else
  : "${CERT_EMAIL:?Set CERT_EMAIL for Lets Encrypt expiry notices}"
  # DoubleAgent doesn't listen on port 80, so certbot's standalone server can use it, now and at renewal.
  # The HTTP servers use the main certificate for the main, sub and cross-site names (collect/servers/Certs.ts).
  certbot certonly --standalone --non-interactive --agree-tos -m "$CERT_EMAIL" --keep-until-expiring \
    --cert-name "$MAIN_DOMAIN" -d "$MAIN_DOMAIN" -d "$SUB_DOMAIN" -d "$CROSS_DOMAIN"
  certbot certonly --standalone --non-interactive --agree-tos -m "$CERT_EMAIL" --keep-until-expiring \
    --cert-name "$TLS_DOMAIN" -d "$TLS_DOMAIN"

  # DoubleAgent reads the certificates once, at start, so restart it after a renewal.
  mkdir -p /etc/letsencrypt/renewal-hooks/deploy
  cat >/etc/letsencrypt/renewal-hooks/deploy/restart-double-agent.sh <<EOF
#!/usr/bin/env bash
export HOME="$HOME" PM2_HOME="${PM2_HOME:-$HOME/.pm2}"
PATH="$NODE_BIN_DIR:\$PATH" pm2 restart da --update-env || {
 echo "Failed to restart da after renewal" >&2
 exit 1
}
EOF
  chmod +x /etc/letsencrypt/renewal-hooks/deploy/restart-double-agent.sh
  systemctl list-timers certbot.timer --no-pager || true
  ls -l "/etc/letsencrypt/live/$MAIN_DOMAIN" "/etc/letsencrypt/live/$TLS_DOMAIN"
fi

log "Done"
cat <<EOF
Next:
  - Add this machine's address as the repository secret DA_SERVER, and its host key as the secret KNOWN_HOSTS:
      ssh-keyscan -t ed25519 ${THIS_IP:-<this machine>}
  - Put the deploy key's public half in /root/.ssh/authorized_keys.
  - Add the repository secret DA_CONTROLLER_TOKEN (a long random value, e.g. from openssl rand -hex 32). The Rsync
    workflow writes it into $DA_DIR/.env; deploy.sh uses the token already there.
  - Run the Rsync workflow, then .github/workflows/double-agent-check.yml (or server/check.sh) to test.
EOF
