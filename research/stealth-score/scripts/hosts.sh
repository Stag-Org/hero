#!/usr/bin/env bash
# Adds or removes the /etc/hosts line that points DoubleAgent's four test host names at this machine. The local
# Stealth Score DoubleAgent test needs it (../README.md); CI uses a network namespace's own hosts file instead.
#
#   research/stealth-score/scripts/hosts.sh status        # exits 1 when a name is missing; needs no sudo
#   sudo research/stealth-score/scripts/hosts.sh add
#   sudo research/stealth-score/scripts/hosts.sh remove
#
# Only these four names on 127.0.0.1 or ::1 are touched: other names on the same line, other lines and comments stay.
# HOSTS_FILE names another file to edit (for tests).
set -euo pipefail

names="double-agent.collect sub.double-agent.collect tls.double-agent.collect double-agent-external.collect"
hosts_file="${HOSTS_FILE:-/etc/hosts}"

# the names that have no line for 127.0.0.1 or ::1
missing() {
  awk -v names="$names" '
    { sub(/\r$/, ""); sub(/#.*/, "") }
    $1 == "127.0.0.1" || $1 == "::1" { for (i = 2; i <= NF; i++) found[$i] = 1 }
    END {
      count = split(names, list, " ")
      for (i = 1; i <= count; i++) if (!(list[i] in found)) out = out (out == "" ? "" : " ") list[i]
      print out
    }' "$hosts_file"
}

without_names() {
  awk -v names="$names" '
    BEGIN { count = split(names, list, " "); for (i = 1; i <= count; i++) ours[list[i]] = 1 }
    {
      hash = index($0, "#")
      entry = hash ? substr($0, 1, hash - 1) : $0
      comment = hash ? substr($0, hash) : ""
      fields = split(entry, field, /[ \t\r]+/)
      first = field[1] == "" ? 2 : 1
      if (field[first] != "127.0.0.1" && field[first] != "::1") { print; next }
      kept = ""; removed = 0
      for (i = first + 1; i <= fields; i++) {
        if (field[i] in ours) removed = 1
        else if (field[i] != "") kept = kept " " field[i]
      }
      if (!removed) print
      else if (kept != "") print field[first] kept (comment == "" ? "" : " " comment)
      else if (comment != "") print comment
    }' "$hosts_file"
}

require_write() {
  if [ ! -w "$hosts_file" ]; then
    echo "Can't write $hosts_file. Run: sudo $0 $1" >&2
    exit 1
  fi
}

case "${1:-}" in
  status)
    absent="$(missing)"
    if [ -n "$absent" ]; then
      echo "Not in $hosts_file: $absent"
      exit 1
    fi
    echo "$hosts_file has DoubleAgent's four host names."
    ;;
  add)
    absent="$(missing)"
    if [ -z "$absent" ]; then
      echo "$hosts_file already has DoubleAgent's four host names."
      exit 0
    fi
    require_write add
    # start on a new line when the file's last line has no line break
    if [ -s "$hosts_file" ] && [ -n "$(tail -c 1 "$hosts_file")" ]; then echo >>"$hosts_file"; fi
    echo "127.0.0.1 $absent" >>"$hosts_file"
    echo "Added to $hosts_file: $absent"
    ;;
  remove)
    if [ "$(missing)" = "$names" ]; then
      echo "$hosts_file has none of DoubleAgent's host names."
      exit 0
    fi
    edited="$(mktemp)"
    trap 'rm -f "$edited"' EXIT
    without_names >"$edited"
    if cmp -s "$edited" "$hosts_file"; then
      echo "$hosts_file has none of DoubleAgent's host names."
      exit 0
    fi
    require_write remove
    # write into the file, so it keeps its owner and permissions
    cat "$edited" >"$hosts_file"
    echo "Removed DoubleAgent's host names from $hosts_file."
    ;;
  *)
    echo "Usage: $0 status | add | remove   (add and remove need sudo)" >&2
    exit 2
    ;;
esac
