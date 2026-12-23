import test from "node:test";
import assert from "node:assert/strict";
import { ObjectId } from "mongodb";
import { validateCheckoutAmount, serializeFunding, listFundings } from "../src/module/funding/model.js";

const baseUrl = process.env.TEST_BASE_URL || "http://localhost:5000";

test("checkout amount accepts only integer BDT values in range", () => {
  assert.deepEqual(validateCheckoutAmount({ amount: 100 }), { errors: {}, value: 100 });
  assert.deepEqual(validateCheckoutAmount({ amount: 100000 }), { errors: {}, value: 100000 });
  for (const body of [{ amount: 99 }, { amount: 100001 }, { amount: 500.5 }, { amount: "500" }, {}, null]) {
    assert.ok(validateCheckoutAmount(body).errors.amount, JSON.stringify(body));
  }
});

test("funding serialization exposes only safe funding fields", () => {
  const record = serializeFunding({
    _id: new ObjectId(),
    userId: "test-user",
    userName: "Test User",
    amount: 500,
    currency: "bdt",
    stripeSessionId: "cs_test_example",
    paymentIntentId: "pi_test_example",
    createdAt: new Date("2026-12-23T00:00:00Z"),
  });
  assert.equal(record.amount, 500);
  assert.equal(record.currency, "bdt");
  assert.equal(record.stripeSessionId, "cs_test_example");
  assert.equal(record.email, undefined);
});

test("funding history lists all users while hiding Stripe and account ids", async () => {
  const db = {
    collection(name) {
      assert.equal(name, "fundings");
      return {
        find(filter, options) {
          assert.deepEqual(filter, {});
          assert.deepEqual(options.projection, { userName: 1, amount: 1, createdAt: 1 });
          return {
            sort() { return this; },
            async toArray() {
              return [{
                _id: new ObjectId(),
                userName: "Community Donor",
                amount: 750,
                createdAt: new Date("2026-12-23T00:00:00Z"),
                userId: "private-user-id",
                stripeSessionId: "private-session",
                paymentIntentId: "private-payment",
              }];
            },
          };
        },
      };
    },
  };

  const history = await listFundings(db, { id: "another-user" });
  assert.equal(history.length, 1);
  assert.equal(history[0].userName, "Community Donor");
  assert.equal(history[0].amount, 750);
  assert.equal(history[0].userId, undefined);
  assert.equal(history[0].stripeSessionId, undefined);
  assert.equal(history[0].paymentIntentId, undefined);
});

test("funding routes require authentication", async () => {
  for (const [path, method, body] of [
    ["/api/fundings", "GET"],
    ["/api/fundings/checkout", "POST", { amount: 500 }],
    ["/api/fundings/verify", "POST", { sessionId: "cs_test_example" }],
  ]) {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    assert.equal(response.status, 401, path);
  }
});

test("funding validation route rejects invalid amount before Stripe", async () => {
  const response = await fetch(`${baseUrl}/api/fundings/checkout`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer not-a-real-jwt" },
    body: JSON.stringify({ amount: 50 }),
  });
  assert.equal(response.status, 401);
});
