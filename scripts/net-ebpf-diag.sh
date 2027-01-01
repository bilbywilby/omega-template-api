#!/usr/bin/env bash
set -euo pipefail

# READ-ONLY diag: inspect cgroup eBPF attachments and sock_diag/netlink pollers.
# Guardrails: does NOT detach/attach programs, does NOT modify sysctl/firewall/cgroup state.
# Run as root for full visibility.

if [ "${EUID:-$(id -u)}" -ne 0 ]; then
  echo "[warn] not running as root; output may be incomplete" >&2
fi

echo "== host =="
date -u +"ts=%Y-%m-%dT%H:%M:%SZ"
uname -r

echo "== cgroup v2 mount =="
CGROUP_MNT=$(findmnt -t cgroup2 -o TARGET -n 2>/dev/null | head -n 1 || true)
echo "cgroup2_mount=${CGROUP_MNT:-none}"

echo "== cgroup bpf attachments (effective) =="
if [ -n "${CGROUP_MNT:-}" ] && command -v bpftool >/dev/null 2>&1; then
  sudo -n bpftool cgroup show "$CGROUP_MNT" effective 2>/dev/null || bpftool cgroup show "$CGROUP_MNT" effective 2>/dev/null || true
else
  echo "bpftool missing or no cgroup2 mount"
fi

echo "== bpf programs =="
if command -v bpftool >/dev/null 2>&1; then
  bpftool prog show 2>/dev/null || true
  echo "== bpf links =="
  bpftool link show 2>/dev/null || true
  echo "== bpf net (xdp/tc/flow_dissector) =="
  bpftool net show 2>/dev/null || true
else
  echo "bpftool not installed"
fi

echo "== pinned bpf objects =="
ls -la /sys/fs/bpf 2>/dev/null | head -n 60 || true

echo "== netlink sockets (protocol 4 = sock_diag) =="
awk 'NR==1 || $2 == "4" {print}' /proc/net/netlink 2>/dev/null || true
if command -v ss >/dev/null 2>&1; then
  echo "== ss netlink =="
  ss -A netlink -p 2>/dev/null | head -n 60 || true
fi

echo "== optional live sock_diag trace (read-only, 5s) =="
if command -v bpftrace >/dev/null 2>&1 && [ "${EUID:-$(id -u)}" -eq 0 ]; then
  echo "running 5s bpftrace probe for sock_diag_rcv..."
  timeout 7 bpftrace -e 'kfunc:sock_diag_rcv, kprobe:sock_diag_rcv { @diag_callers[comm, pid] = count(); } interval:s:5 { print(@diag_callers); exit(); }' 2>/dev/null || echo "probe unavailable on this kernel/build (symbol may be absent/inlined)"
else
  echo "skipped (need root + bpftrace)"
fi
