# Linux Network Diagnostics (Read-Only)

These notes/scripts help diagnose host networking drops/contention. They are **read-only** and intended for triage.

## Guardrails

- **Run as root** (or with sufficient capabilities) for full visibility (`bpftrace`, `bpftool`, `/proc`/trace access).
- **Read-only only:** no `sysctl -w`, no `ethtool -G/-K/-C`, no `ip link set`, no `bpftool prog detach`, no firewall changes.
- Run on a canary host first; tracing can add overhead under heavy load.
- Verify kernel support before relying on BTF/kfunc probes (`uname -r`, `bpftool btf dump`).

## 1) softnet backlog vs NIC ring drops

Use when packets drop and you need to separate CPU/NAPI starvation from NIC/driver ring starvation.

Script: `scripts/net-softnet-triage.sh`

Signals:
- `/proc/net/softnet_stat` column 3 (`time_squeeze`) rising => softirq/NAPI budget exhaustion on that CPU.
- `rx_missed_errors`/`rx_fifo_errors` rising with flat `time_squeeze` => ring/DMA/refill pressure.
- Both rising => CPU backpressure spilling into ring.

## 2) skb/tcp drop reasons (bpftrace)

Use when you need reason-code buckets (`skb_drop_reason`) and TCP drop correlation.

Script: `scripts/net-drop-trace.bt` (bpftrace)

Signals:
- `SOCKET_RCVBUFF` / `CPU_BACKLOG` / `PROTO_MEM` => backlog/buffer pressure.
- `NETFILTER_DROP` => netfilter path.
- Correlate with `nstat` (`TcpExtOfoPrune`, `TcpExtTCPRcvQDrop`, `TcpExtOfoQueue`).

Caveats:
- XDP/early TC drops may occur before `kfree_skb`.
- `kfunc:tcp_drop` name/availability varies by kernel; fallback to tracepoint/kprobe as needed.

## 3) cgroup eBPF + sock_diag pollers

Use when binds/connects/socket behavior looks mutated or diagnostic polling is noisy.

Script: `scripts/net-ebpf-diag.sh`

Signals:
- `bpftool cgroup show` / `bpftool net show` => attached cgroup/tc/xdp programs.
- `ss -A netlink -p` + `sock_diag_rcv` trace => processes polling sock_diag.

Caveats:
- Namespace visibility matters; run from host/init netns for full attribution.
- Pinned BPF objects may outlive original loader.
