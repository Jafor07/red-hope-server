import test from "node:test";
import assert from "node:assert/strict";
import app from "../src/app.js";

let server;
let baseUrl;

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", () => resolve());
  });
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test("GET / describes the API", async () => {
  const res = await fetch(`${baseUrl}/`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.service, "red-hope-server");
  assert.equal(body.status, "running");
});

test("GET /api/health reports database status honestly", async () => {
  const res = await fetch(`${baseUrl}/api/health`);
  const body = await res.json();

  assert.equal(body.service, "red-hope-server");
  assert.ok(["connected", "not_configured", "unreachable"].includes(body.database));
  assert.equal(typeof body.checkedAt, "string");

  if (!process.env.MONGODB_URI) {
    assert.equal(res.status, 200);
    assert.equal(body.status, "degraded");
    assert.equal(body.database, "not_configured");
  } else if (body.status === "ok") {
    assert.equal(res.status, 200);
    assert.equal(body.database, "connected");
  }
});

test("CORS allows the configured client origin", async () => {
  const origin = process.env.CLIENT_URL || "http://localhost:3000";
  const res = await fetch(`${baseUrl}/`, { headers: { Origin: origin } });
  assert.equal(res.headers.get("access-control-allow-origin"), origin);
  assert.equal(res.headers.get("x-powered-by"), null);
});

test("CORS preflight returns 204 with authorization headers", async () => {
  const origin = (process.env.CLIENT_URL || "http://localhost:3000").replace(/\/+$/, "");
  const res = await fetch(`${baseUrl}/api/fundings/checkout`, {
    method: "OPTIONS",
    headers: {
      Origin: origin,
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "authorization,content-type",
    },
  });
  assert.equal(res.status, 204);
  assert.equal(res.headers.get("access-control-allow-origin"), origin);
  assert.match(res.headers.get("access-control-allow-methods") || "", /POST/);
  assert.match(res.headers.get("access-control-allow-headers") || "", /Authorization/i);
});

test("unknown routes return 404 JSON", async () => {
  const res = await fetch(`${baseUrl}/api/does-not-exist`);
  assert.equal(res.status, 404);
  const body = await res.json();
  assert.equal(body.message, "Route not found");
});

test("invalid JSON body returns 400 JSON", async () => {
  const res = await fetch(`${baseUrl}/api/health`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{broken",
  });
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.message, "Invalid JSON body");
});
