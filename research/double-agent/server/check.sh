#!/usr/bin/env bash
#
# Smoke-tests a deployed DoubleAgent server from the outside, the way BrowserStack's browsers will reach it.
#
#   DA_CONTROLLER_TOKEN=<token> double-agent/server/check.sh <MAIN_DOMAIN> <CROSS_DOMAIN> [COLLECT_PORT]
#
# DA_CONTROLLER_TOKEN is collect-controller's token (the repository secret of that name, or DA_CONTROLLER_TOKEN in
# ~/double-agent/.env on the server).
# SUB_DOMAIN and TLS_DOMAIN default to sub.<MAIN_DOMAIN> and tls.<MAIN_DOMAIN>; set them to override.
# Needs bash, curl, GNU timeout, openssl and dig (or getent). Exits non-zero if anything fails.
#
# DoubleAgent doesn't listen on 443 itself: it starts its plugin servers on ports from 3001 up when a
# session starts. So this asks collect-controller for a basic assignment (which starts a session), then
# checks that every https:// and wss:// address in it completes a TLS handshake with a certificate that
# verifies for its host name, and that every http:// address accepts a connection.

set -uo pipefail

MAIN_DOMAIN="${1:?Usage: check.sh <MAIN_DOMAIN> <CROSS_DOMAIN> [COLLECT_PORT]}"
CROSS_DOMAIN="${2:?Usage: check.sh <MAIN_DOMAIN> <CROSS_DOMAIN> [COLLECT_PORT]}"
COLLECT_PORT="${3:-3000}"
: "${DA_CONTROLLER_TOKEN:?Set DA_CONTROLLER_TOKEN to the collect-controller token}"
SUB_DOMAIN="${SUB_DOMAIN:-sub.$MAIN_DOMAIN}"
TLS_DOMAIN="${TLS_DOMAIN:-tls.$MAIN_DOMAIN}"
NAMES=("$MAIN_DOMAIN" "$SUB_DOMAIN" "$TLS_DOMAIN" "$CROSS_DOMAIN")

failures=0
pass() { printf '  \033[32mOK\033[0m   %s\n' "$*"; }
fail() { printf '  \033[31mFAIL\033[0m %s\n' "$*"; failures=$((failures + 1)); }

resolve() {
  if command -v dig >/dev/null; then dig +short A "$1" | tail -n1; else getent ahostsv4 "$1" | awk '{print $1; exit}'; fi
}

# Prints the certificate's expiry and returns 0 when the handshake verifies for the host name.
tls_ok() {
  local host="$1" port="$2" out
  out="$(timeout -k 2s 10s openssl s_client -connect "$host:$port" -servername "$host" -verify_hostname "$host" \
    -verify_return_error </dev/null 2>/dev/null)" || return 1
  grep -q 'Verify return code: 0 (ok)' <<<"$out" || return 1
  openssl x509 -noout -enddate <<<"$out" 2>/dev/null | sed 's/notAfter=/expires /'
}

echo "1. DNS"
ip=""
for name in "${NAMES[@]}"; do
  addr="$(resolve "$name")"
  if [[ -z "$addr" ]]; then
    fail "$name does not resolve"
  else
    pass "$name -> $addr"
    if [[ -n "$ip" && "$addr" != "$ip" ]]; then fail "$name resolves to $addr, but $MAIN_DOMAIN to $ip"; fi
    ip="${ip:-$addr}"
  fi
done

# GET from collect-controller with its token. The header goes in on stdin, so the token isn't in the process list.
controller_get() {
  printf 'Authorization: Bearer %s\n' "$DA_CONTROLLER_TOKEN" | curl -s -H @- "$@"
}

echo "2. collect-controller on port $COLLECT_PORT"
controller="http://$MAIN_DOMAIN:$COLLECT_PORT"
code="$(controller_get -o /dev/null -w '%{http_code}' --max-time 10 "$controller/favicon.ico")"
if [[ "$code" == 200 ]]; then
  pass "$controller answers"
elif [[ "$code" == 401 ]]; then
  fail "$controller refused the token: DA_CONTROLLER_TOKEN isn't the one in the server's ~/double-agent/.env"
elif [[ "$code" == 000 ]]; then
  fail "$controller didn't answer. Is port $COLLECT_PORT open to this machine (CONTROLLER_ALLOW_FROM in server/README.md)?"
else
  fail "$controller/favicon.ico returned '$code'"
fi

echo "3. A basic assignment"
check_user="da-check-$(date +%s)-$$-$RANDOM"
finish_check() {
  if ! controller_get -f --max-time 10 "$controller/finish?userId=$check_user" >/dev/null; then
    echo "Failed to release check assignment $check_user" >&2
    exit 1
  fi
}
trap finish_check EXIT
assignment="$(controller_get --max-time 30 "$controller/?userId=$check_user")"
mapfile -t urls < <(grep -oE '(https?|wss?)://[^"\\ ]+' <<<"$assignment" | sort -u)
if [[ ${#urls[@]} -eq 0 ]]; then
  fail "the assignment has no URLs. Response: ${assignment:0:300}"
else
  pass "${#urls[@]} URLs"
fi

echo "4. Plugin servers"
declare -A seen_tls=() checked=()
secure_ports=()
for url in "${urls[@]}"; do
  scheme="${url%%://*}"
  hostport="${url#*://}"; hostport="${hostport%%/*}"; hostport="${hostport%%\?*}"
  host="${hostport%%:*}"
  port="${hostport##*:}"
  [[ "$port" == "$host" ]] && { [[ $scheme == https || $scheme == wss ]] && port=443 || port=80; }
  [[ -n "${checked[$scheme-$host:$port]:-}" ]] && continue
  checked[$scheme-$host:$port]=1
  if [[ $scheme == https || $scheme == wss ]]; then
    secure_ports+=("$port")
    if expiry="$(tls_ok "$host" "$port")"; then
      pass "TLS $host:$port ($expiry)"
      seen_tls[$host]=1
    else
      fail "TLS $host:$port: no connection, or the certificate doesn't verify for $host"
    fi
  else
    if curl -s -o /dev/null --max-time 10 "http://$host:$port/"; then
      pass "HTTP $host:$port"
    else
      fail "HTTP $host:$port: no connection (firewall?)"
    fi
  fi
done

echo "5. A valid certificate for every host name"
for name in "${NAMES[@]}"; do
  if [[ -n "${seen_tls[$name]:-}" ]]; then pass "$name"; continue; fi
  # Not in this assignment's URLs: try its name on each TLS port the assignment used.
  ok=0
  for port in $(printf '%s\n' "${secure_ports[@]}" | sort -u); do
    if expiry="$(tls_ok "$name" "$port")"; then pass "$name on port $port ($expiry)"; ok=1; break; fi
  done
  [[ $ok -eq 1 ]] || fail "$name: no TLS port presented a certificate that verifies for it"
done

echo
if [[ $failures -eq 0 ]]; then
  echo "All checks passed."
else
  echo "$failures check(s) failed."
  exit 1
fi
