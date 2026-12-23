import test from "node:test";
import assert from "node:assert/strict";
import app from "../src/app.js";
import { requireActive, requireRole } from "../src/middleware/requireRole.js";

// verifyToken needs CLIENT_URL to locate the client's JWKS endpoint.
process.env.CLIENT_URL ||= "http://localhost:3000";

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

test("GET /api/auth/me rejects a request without a token", async () => {
  const res = await fetch(`${baseUrl}/api/auth/me`);
  assert.equal(res.status, 401);
  const body = await res.json();
  assert.equal(body.message, "Please log in again");
});

test("GET /api/auth/me rejects a non-Bearer authorization header", async () => {
  const res = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: "Basic abc123" },
  });
  assert.equal(res.status, 401);
});

test("GET /api/auth/me rejects a malformed token", async () => {
  const res = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: "Bearer not-a-real-jwt" },
  });
  assert.equal(res.status, 401);
  const body = await res.json();
  assert.equal(body.message, "Please log in again");
});

test("GET /api/auth/me rejects a well-shaped token signed by nobody", async () => {
  // Header + payload (sub looks like an ObjectId) + fake signature.
  const fake =
    "eyJhbGciOiJFZERTQSIsImtpZCI6ImZha2UifQ." +
    "eyJzdWIiOiI2NWYwMDAwMDAwMDAwMDAwMDAwMDAwMDAiLCJpc3MiOiJodHRwOi8vbG9jYWxob3N0OjMwMDAiLCJhdWQiOiJodHRwOi8vbG9jYWxob3N0OjMwMDAifQ." +
    "ZmFrZXNpZ25hdHVyZQ";
  const res = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${fake}` },
  });
  assert.equal(res.status, 401);
});

// --- guards (unit) -------------------------------------------------------

function runGuard(guard, user) {
  let status = 200;
  let body;
  let nextCalled = false;
  const req = { user };
  const res = {
    status(code) {
      status = code;
      return this;
    },
    json(payload) {
      body = payload;
      return this;
    },
  };
  guard(req, res, () => {
    nextCalled = true;
  });
  return { status, body, nextCalled };
}

test("requireRole lets listed roles through and blocks others", () => {
  const adminOnly = requireRole("admin");
  assert.equal(runGuard(adminOnly, { role: "admin" }).nextCalled, true);

  const blocked = runGuard(adminOnly, { role: "donor" });
  assert.equal(blocked.nextCalled, false);
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.message, "Not allowed");
});

test("requireRole returns 401 when req.user is missing", () => {
  const result = runGuard(requireRole("admin"), undefined);
  assert.equal(result.nextCalled, false);
  assert.equal(result.status, 401);
});

test("requireActive blocks blocked users but allows active ones", () => {
  assert.equal(
    runGuard(requireActive, { role: "donor", status: "active" }).nextCalled,
    true,
  );

  const blocked = runGuard(requireActive, { role: "donor", status: "blocked" });
  assert.equal(blocked.nextCalled, false);
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.message, "Your account is blocked");
});
