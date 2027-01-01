// Run: node scripts/loadtest.js
const BASE = process.env.BASE_URL || "http://localhost:8080/api";
const CONCURRENCY = Number(process.env.CONCURRENCY) || 20;
const DURATION_S = Number(process.env.DURATION_S) || 30;

let requests = 0, errors = 0, totalMs = 0;

async function worker() {
  const email = `load_${Date.now()}_${Math.random().toString(36).slice(2)}@test.com`;
  let token;

  // register
  {
    const t0 = performance.now();
    const res = await fetch(`${BASE}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password: "loadtest123" }),
    });
    const body = await res.json().catch(() => ({}));
    token = body.token;
    requests++; totalMs += performance.now() - t0;
    if (!token) { errors++; return; }
  }

  const auth = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

  while (Date.now() - start < DURATION_S * 1000) {
    const t0 = performance.now();
    // create project
    let res = await fetch(`${BASE}/projects`, {
      method: "POST", headers: auth,
      body: JSON.stringify({ name: `P${Math.random()}`, template_id: 1 }),
    });
    requests++; totalMs += performance.now() - t0;
    if (res.status >= 500) { errors++; continue; }
    const proj = await res.json().catch(() => ({}));
    const pid = proj.id;
    if (!pid) { errors++; continue; }

    // write text (asset 1 may not exist; ignore 404, count 5xx)
    {
      const t1 = performance.now();
      res = await fetch(`${BASE}/projects/${pid}/assets/1/text`, {
        method: "PUT", headers: { ...auth },
        body: JSON.stringify({ text: "x".repeat(1024) }),
      });
      requests++; totalMs += performance.now() - t1;
      if (res.status >= 500) errors++;
    }

    // read text
    {
      const t1 = performance.now();
      res = await fetch(`${BASE}/projects/${pid}/assets/1/text`, { headers: auth });
      requests++; totalMs += performance.now() - t1;
      if (res.status >= 500) errors++;
    }

    // delete project
    {
      const t1 = performance.now();
      res = await fetch(`${BASE}/projects/${pid}`, { method: "DELETE", headers: auth });
      requests++; totalMs += performance.now() - t1;
      if (res.status >= 500) errors++;
    }
  }
}

const start = Date.now();
await Promise.all(Array.from({ length: CONCURRENCY }, worker));

const elapsed = (Date.now() - start) / 1000;
console.log(`\n--- Load Test Results ---`);
console.log(`Duration:    ${elapsed.toFixed(1)}s`);
console.log(`Requests:    ${requests}`);
console.log(`RPS:         ${(requests / elapsed).toFixed(1)}`);
console.log(`Errors:      ${errors} (${requests ? (100 * errors / requests).toFixed(2) : 0}%)`);
console.log(`Avg latency: ${(requests ? totalMs / requests : 0).toFixed(1)} ms`);
