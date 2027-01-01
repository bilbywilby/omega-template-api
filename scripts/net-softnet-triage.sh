#!/usr/bin/env bash
set -euo pipefail

# READ-ONLY triage: samples /proc/net/softnet_stat and NIC ethtool counters.
# Guardrails: does NOT change sysctl, ethtool, ip, tc, or firewall state.
# Run as root for full visibility. Usage: NIC=eth0 ./scripts/net-softnet-triage.sh [seconds]

NIC=${NIC:-${1:-}}
WINDOW=${WINDOW:-${2:-5}}

if [ -z "$NIC" ]; then
  echo "usage: NIC=<iface> $0 [window_seconds]" >&2
  echo "available interfaces:" >&2
  ls -1 /sys/class/net 2>/dev/null >&2 || true
  exit 2
fi

if [ ! -d "/sys/class/net/$NIC" ]; then
  echo "interface not found: $NIC" >&2
  exit 2
fi

if [ "${EUID:-$(id -u)}" -ne 0 ]; then
  echo "[warn] not running as root; some counters may be unavailable" >&2
fi

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

echo "== host =="
date -u +"ts=%Y-%m-%dT%H:%M:%SZ"
uname -r

echo "== nic =="
echo "nic=$NIC"
ip -s link show dev "$NIC" | sed -n '1,40p' || true

echo "== softnet before =="
awk '{print NR-1, $1, $2, $3}' /proc/net/softnet_stat > "$TMP/softnet.1"
cat "$TMP/softnet.1"

echo "== ethtool counters before =="
ethtool -S "$NIC" 2>/dev/null | grep -iE 'drop|miss|fifo|disc|err|alloc|buf|timeout' | sort > "$TMP/nic.1" || true
cat "$TMP/nic.1"

echo "== ring/settings (read-only) =="
ethtool -g "$NIC" 2>/dev/null || true
ethtool -k "$NIC" 2>/dev/null | grep -E 'generic-receive-offload|large-receive-offload|rx-gro-hw|rx-udp-gro-forwarding' || true
sysctl net.core.netdev_budget net.core.netdev_budget_usecs net.core.netdev_max_backlog 2>/dev/null || true

echo "== sampling ${WINDOW}s =="
sleep "$WINDOW"

echo "== softnet deltas =="
awk '{print NR-1, $1, $2, $3}' /proc/net/softnet_stat > "$TMP/softnet.2"
paste "$TMP/softnet.1" "$TMP/softnet.2" | awk '{
  d_p=strtonum("0x"$6)-strtonum("0x"$2);
  d_d=strtonum("0x"$7)-strtonum("0x"$3);
  d_s=strtonum("0x"$8)-strtonum("0x"$4);
  if(d_p||d_d||d_s) printf "cpu=%s d_processed=%d d_dropped=%d d_time_squeeze=%d\n", $1, d_p, d_d, d_s
}'

echo "== nic counter diff =="
ethtool -S "$NIC" 2>/dev/null | grep -iE 'drop|miss|fifo|disc|err|alloc|buf|timeout' | sort > "$TMP/nic.2" || true
diff -u "$TMP/nic.1" "$TMP/nic.2" || true

echo "== interrupts (read-only) =="
grep -E "$NIC" /proc/interrupts | head -n 32 || true

echo "== rx queue rps/rfs (read-only) =="
for f in /sys/class/net/"$NIC"/queues/rx-*/rps_cpus /sys/class/net/"$NIC"/queues/rx-*/rps_flow_cnt; do
  [ -e "$f" ] && printf '%s: %s\n' "$f" "$(cat "$f")"
done | head -n 40
