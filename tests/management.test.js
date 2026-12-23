import test from "node:test";
import assert from "node:assert/strict";
import { ObjectId } from "mongodb";
import {
  changeUserRole,
  changeUserStatus,
  listUsers,
  parseUserListQuery,
  validateRoleBody,
  validateStatusBody,
} from "../src/module/user/model.js";
import { getDashboardStats, getRequestChart } from "../src/module/stats/model.js";
import { closeDB, getDB, isDbConfigured } from "../src/config/db.js";

const baseUrl = process.env.TEST_BASE_URL || "http://localhost:5000";

function fakeDbWithCollection(collectionName, methods) {
  return {
    collection(name) {
      assert.equal(name, collectionName);
      return methods;
    },
  };
}

test("parseUserListQuery applies defaults and validates page, limit and status", () => {
  assert.deepEqual(parseUserListQuery({}), {
    errors: {},
    value: { page: 1, limit: 10, status: null },
  });
  assert.deepEqual(parseUserListQuery({ page: "2", limit: "3", status: "active" }), {
    errors: {},
    value: { page: 2, limit: 3, status: "active" },
  });
  assert.ok(parseUserListQuery({ page: "0" }).errors.page);
  assert.ok(parseUserListQuery({ limit: "11" }).errors.limit);
  assert.ok(parseUserListQuery({ status: "deleted" }).errors.status);
});

test("status and role bodies accept only server-whitelisted values", () => {
  assert.deepEqual(validateStatusBody({ status: " blocked " }), { errors: {}, value: "blocked" });
  assert.deepEqual(validateStatusBody({ status: "deleted" }).errors.status, "Status must be active or blocked.");
  assert.deepEqual(validateRoleBody({ role: " volunteer " }), { errors: {}, value: "volunteer" });
  assert.ok(validateRoleBody({ role: "superadmin" }).errors.role);
});

test("user listing uses status filters and the public-safe serialized shape", async () => {
  const docs = [{
    _id: new ObjectId(), name: "Test User", email: "test@example.com", role: "donor", status: "active", createdAt: new Date("2026-01-01T00:00:00Z"),
  }];
  const db = fakeDbWithCollection("user", {
    async countDocuments(filter) { assert.deepEqual(filter, { status: "active" }); return 1; },
    find(filter) {
      assert.deepEqual(filter, { status: "active" });
      return {
        sort() { return this; }, skip() { return this; }, limit() { return this; },
        async toArray() { return docs; },
      };
    },
  });
  const result = await listUsers(db, { page: 1, limit: 10, status: "active" });
  assert.equal(result.total, 1);
  assert.equal(result.data[0].email, "test@example.com");
  assert.equal(result.data[0].password, undefined);
});

test("admin cannot block or change its own account", async () => {
  const db = { collection: () => ({}) };
  const admin = { id: new ObjectId().toString() };
  assert.equal((await changeUserStatus(db, admin.id, "blocked", admin)).outcome, "own_account");
  assert.equal((await changeUserRole(db, admin.id, "volunteer", admin)).outcome, "own_account");
});

test("stats and chart methods return expected shapes", async () => {
  const calls = [];
  const db = {
    collection(name) {
      if (name === "user") {
        return { countDocuments(filter) { calls.push([name, filter]); if (filter.role === "donor") return 2; return 5; } };
      }
      if (name === "donationRequests") {
        return {
          countDocuments(filter) { calls.push([name, filter]); return Object.keys(filter).length ? 3 : 10; },
          aggregate() { return { toArray: async () => [{ _id: "2026-12-23", count: 4 }] }; },
        };
      }
      if (name === "fundings") {
        return {
          aggregate() { return { toArray: async () => [{ total: 1250 }] }; },
        };
      }
      throw new Error(`unexpected collection ${name}`);
    },
  };
  const stats = await getDashboardStats(db);
  assert.equal(stats.totalUsers, 5);
  assert.equal(stats.totalDonors, 2);
  assert.equal(stats.totalRequests, 10);
  assert.equal(stats.totalFunding, 1250);
  const chart = await getRequestChart(db, "daily");
  assert.deepEqual(chart, [{ label: "2026-12-23", count: 4 }]);
});

test("Phase 7 management routes reject missing tokens", async () => {
  for (const path of ["/api/users", "/api/users/64b000000000000000000001/status", "/api/users/64b000000000000000000001/role", "/api/stats", "/api/stats/chart", "/api/donation-requests"] ) {
    const method = path.includes("/status") || path.includes("/role") ? "PATCH" : "GET";
    const response = await fetch(`${baseUrl}${path}`, { method });
    assert.equal(response.status, 401, path);
  }
});

test(
  "Phase 7 live user and stats operations enforce admin/staff roles",
  { skip: !isDbConfigured() && "MONGODB_URI is not configured" },
  async () => {
    const db = await getDB();
    const stamp = `test-p7-${Date.now()}`;
    const id = new ObjectId();
    try {
      await db.collection("user").insertOne({
        _id: id,
        name: "Phase Seven Test",
        email: `${stamp}@example.com`,
        role: "donor",
        status: "active",
        bloodGroup: "O+",
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const listed = await listUsers(db, { page: 1, limit: 10, status: null });
      assert.equal(listed.data.some((user) => user.id === id.toString()), true);

      const blocked = await changeUserStatus(db, id.toString(), "blocked", { id: new ObjectId().toString() });
      assert.equal(blocked.outcome, "ok");
      assert.equal(blocked.user.status, "blocked");

      const promoted = await changeUserRole(db, id.toString(), "volunteer", { id: new ObjectId().toString() });
      assert.equal(promoted.outcome, "ok");
      assert.equal(promoted.user.role, "volunteer");

      const stats = await getDashboardStats(db);
      assert.equal(typeof stats.totalUsers, "number");
      assert.equal(typeof stats.totalRequests, "number");
      assert.equal(typeof stats.doneRequests, "number");

      const chart = await getRequestChart(db, "monthly");
      assert.equal(Array.isArray(chart), true);
    } finally {
      await db.collection("user").deleteMany({ email: `${stamp}@example.com` });
      await closeDB();
    }
  },
);
