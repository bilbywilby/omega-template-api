import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  vus: Number(__ENV.VUS || 10),
  duration: __ENV.DURATION || "1m",
  thresholds: {
    "http_req_failed{endpoint:api}": ["rate<0.01"],
    "http_req_duration{endpoint:api}": ["p(95)<500", "p(99)<2000"],
  },
};

const BASE = __ENV.BASE_URL || "http://localhost:8080/api";

let token = null;

function authHeaders() {
  if (!token) {
    const email = `k6_vu${__VU}_iter${__ITER}_${Date.now()}@example.test`;
    const res = http.post(
      `${BASE}/auth/register`,
      JSON.stringify({ email, password: "k6pass123" }),
      {
        headers: { "Content-Type": "application/json" },
        tags: { name: "auth_register", endpoint: "auth" },
      }
    );
    check(res, { "register ok": (r) => r.status === 201 || r.status === 200 || r.status === 409 });
    let body = null;
    try { body = res.json(); } catch (_) {}
    token = body && body.token;
    if (!token) {
      // fallback: try login (user may already exist)
      const login = http.post(
        `${BASE}/auth/login`,
        JSON.stringify({ email, password: "k6pass123" }),
        {
          headers: { "Content-Type": "application/json" },
          tags: { name: "auth_login", endpoint: "auth" },
        }
      );
      let lb = null;
      try { lb = login.json(); } catch (_) {}
      token = lb && lb.token;
    }
  }
  return { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
}

export default function () {
  const headers = authHeaders();
  if (!token) {
    sleep(1);
    return;
  }

  const health = http.get(`${BASE}/health`, { tags: { name: "health", endpoint: "api" } });
  check(health, { "health 200": (r) => r.status === 200 });

  const create = http.post(
    `${BASE}/projects`,
    JSON.stringify({ name: `k6-${__VU}-${__ITER}`, template_id: 1 }),
    { headers, tags: { name: "create_project", endpoint: "api" } }
  );
  check(create, { "create project 201": (r) => r.status === 201 });

  const list = http.get(`${BASE}/projects`, { headers, tags: { name: "list_projects", endpoint: "api" } });
  check(list, { "list projects 200": (r) => r.status === 200 });

  sleep(1);
}
