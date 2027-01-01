import crypto from "node:crypto";
import { inc } from "./metrics.js";

const PRIVATE_RE = /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.|169\.254\.|::1$|fc00:|fe80:)/i;

function isPrivateUrl(urlStr) {
  try {
    const u = new URL(urlStr);
    if (!["http:", "https:"].includes(u.protocol)) return true;
    const host = u.hostname;
    if (host === "localhost" || PRIVATE_RE.test(host)) return true;
    return false;
  } catch {
    return true;
  }
}

export function signPayload(secret, body) {
  return crypto.createHmac("sha256", secret).update(body).digest("hex");
}

export async function deliverWebhook({ url, secret, event, payload, timeoutMs = 5000, retries = 3 }) {
  if (!url) return { ok: false, skipped: true };
  if (isPrivateUrl(url)) {
    inc("webhooks_failed_total");
    return { ok: false, error: "blocked_private_url" };
  }
  const body = JSON.stringify({ event, payload, ts: new Date().toISOString() });
  const headers = { "content-type": "application/json" };
  if (secret) headers["x-omega-signature"] = signPayload(secret, body);

  let lastErr;
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), timeoutMs);
      const res = await fetch(url, { method: "POST", headers, body, signal: ctrl.signal });
      clearTimeout(t);
      if (res.ok) {
        inc("webhooks_sent_total");
        return { ok: true, status: res.status };
      }
      lastErr = new Error(`HTTP ${res.status}`);
    } catch (e) {
      lastErr = e;
    }
    await new Promise((r) => setTimeout(r, 200 * Math.pow(2, attempt)));
  }
  inc("webhooks_failed_total");
  return { ok: false, error: lastErr?.message || "failed" };
}

export async function emitWebhook(event, payload) {
  const url = process.env.WEBHOOK_URL;
  if (!url) return;
  return deliverWebhook({ url, secret: process.env.WEBHOOK_SECRET, event, payload });
}
