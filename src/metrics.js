import client from "node:process";

const counters = {
  requests_total: 0,
  errors_total: 0,
};

export function metricsMiddleware(req, res, next) {
  counters.requests_total += 1;
  res.on("finish", () => {
    if (res.statusCode >= 500) counters.errors_total += 1;
  });
  next();
}

export function incError() { counters.errors_total += 1; }

export function getMetrics({ wsClients = 0 } = {}) {
  const mem = process.memoryUsage();
  return {
    omega_requests_total: counters.requests_total,
    omega_errors_total: counters.errors_total,
    omega_ws_clients: wsClients,
    omega_memory_rss_bytes: mem.rss,
    omega_uptime_seconds: Math.floor(process.uptime()),
  };
}

export function renderPrometheus(metrics) {
  const lines = [
    "# HELP omega_requests_total Total HTTP requests",
    "# TYPE omega_requests_total counter",
    `omega_requests_total ${metrics.omega_requests_total}`,
    "# HELP omega_errors_total Total HTTP 5xx responses",
    "# TYPE omega_errors_total counter",
    `omega_errors_total ${metrics.omega_errors_total}`,
    "# HELP omega_ws_clients Current WebSocket clients",
    "# TYPE omega_ws_clients gauge",
    `omega_ws_clients ${metrics.omega_ws_clients}`,
    "# HELP omega_memory_rss_bytes Process RSS memory",
    "# TYPE omega_memory_rss_bytes gauge",
    `omega_memory_rss_bytes ${metrics.omega_memory_rss_bytes}`,
    "# HELP omega_uptime_seconds Process uptime in seconds",
    "# TYPE omega_uptime_seconds gauge",
    `omega_uptime_seconds ${metrics.omega_uptime_seconds}`,
  ];
  return lines.join("\n") + "\n";
}
