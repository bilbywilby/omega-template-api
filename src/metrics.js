const counters = {
  requests_total: 0,
  errors_total: 0,
  s3_uploads_total: 0,
  s3_downloads_total: 0,
  s3_errors_total: 0,
  webhooks_sent_total: 0,
  webhooks_failed_total: 0,
  assets_created_total: 0,
  assets_deleted_total: 0,
  quota_rejections_total: 0,
  cleanup_orphans_total: 0,
  ws_reauths_total: 0,
  ws_reauth_failures_total: 0,
};

const uploadLatencies = []; // ms, ring buffer last 1000
const UPLOAD_LATENCY_MAX = 1000;

export function metricsMiddleware(req, res, next) {
  counters.requests_total += 1;
  res.on("finish", () => {
    if (res.statusCode >= 500) counters.errors_total += 1;
  });
  next();
}

export function inc(name, n = 1) {
  if (Object.prototype.hasOwnProperty.call(counters, name)) counters[name] += n;
}

export function observeUploadLatency(ms) {
  if (!Number.isFinite(ms) || ms < 0) return;
  uploadLatencies.push(ms);
  if (uploadLatencies.length > UPLOAD_LATENCY_MAX) {
    uploadLatencies.splice(0, uploadLatencies.length - UPLOAD_LATENCY_MAX);
  }
}

function histogram(arr) {
  if (!arr.length) return { p50: 0, p95: 0, p99: 0 };
  const s = [...arr].sort((a, b) => a - b);
  const pick = (q) => s[Math.min(s.length - 1, Math.floor(s.length * q))] || 0;
  return { p50: pick(0.5), p95: pick(0.95), p99: pick(0.99) };
}

export function getMetrics({ wsClients = 0 } = {}) {
  const mem = process.memoryUsage();
  const h = histogram(uploadLatencies);
  return {
    ...counters,
    omega_ws_clients: wsClients,
    omega_memory_rss_bytes: mem.rss,
    omega_uptime_seconds: Math.floor(process.uptime()),
    omega_upload_duration_p50_seconds: +(h.p50 / 1000).toFixed(3),
    omega_upload_duration_p95_seconds: +(h.p95 / 1000).toFixed(3),
    omega_upload_duration_p99_seconds: +(h.p99 / 1000).toFixed(3),
  };
}

export function renderPrometheus(m) {
  const lines = [];
  const gauge = (name, help, value) => {
    lines.push(`# HELP ${name} ${help}`);
    lines.push(`# TYPE ${name} gauge`);
    lines.push(`${name} ${value}`);
  };
  const counter = (name, help, value) => {
    lines.push(`# HELP ${name} ${help}`);
    lines.push(`# TYPE ${name} counter`);
    lines.push(`${name} ${value}`);
  };

  counter("omega_requests_total", "Total HTTP requests", m.requests_total);
  counter("omega_errors_total", "Total HTTP 5xx responses", m.errors_total);
  counter("omega_s3_uploads_total", "Total S3/FS uploads", m.s3_uploads_total);
  counter("omega_s3_downloads_total", "Total S3/FS downloads", m.s3_downloads_total);
  counter("omega_s3_errors_total", "Total S3 errors", m.s3_errors_total);
  counter("omega_webhooks_sent_total", "Total webhooks sent successfully", m.webhooks_sent_total);
  counter("omega_webhooks_failed_total", "Total webhook failures", m.webhooks_failed_total);
  counter("omega_assets_created_total", "Total assets created", m.assets_created_total);
  counter("omega_assets_deleted_total", "Total assets deleted", m.assets_deleted_total);
  counter("omega_quota_rejections_total", "Total quota rejections", m.quota_rejections_total);
  counter("omega_cleanup_orphans_total", "Total orphan objects cleaned", m.cleanup_orphans_total);
  counter("omega_ws_reauths_total", "Total WS reauth successes", m.ws_reauths_total);
  counter("omega_ws_reauth_failures_total", "Total WS reauth failures", m.ws_reauth_failures_total);

  gauge("omega_ws_clients", "Current WebSocket clients", m.omega_ws_clients);
  gauge("omega_memory_rss_bytes", "Process RSS memory", m.omega_memory_rss_bytes);
  gauge("omega_uptime_seconds", "Process uptime in seconds", m.omega_uptime_seconds);
  gauge("omega_upload_duration_p50_seconds", "Upload latency p50 seconds", m.omega_upload_duration_p50_seconds);
  gauge("omega_upload_duration_p95_seconds", "Upload latency p95 seconds", m.omega_upload_duration_p95_seconds);
  gauge("omega_upload_duration_p99_seconds", "Upload latency p99 seconds", m.omega_upload_duration_p99_seconds);

  return lines.join("\n") + "\n";
}
