import test from "node:test";
import assert from "node:assert/strict";
import "dotenv/config";
import { ObjectId } from "mongodb";
import app from "../src/app.js";
import { closeDB, getDB, isDbConfigured } from "../src/config/db.js";
import {
  CONTACTS_COLLECTION,
  validateContactInput,
} from "../src/module/contact/model.js";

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
  await closeDB();
});

// --- validation (no database needed) --------------------------------------

test("validateContactInput accepts a valid message and normalises it", () => {
  const { errors, value } = validateContactInput({
    name: "  Ayesha   Rahman ",
    email: "  AYESHA@Example.COM ",
    message: "  I would like to help with your next blood drive.  ",
    role: "admin",
  });

  assert.deepEqual(errors, {});
  assert.deepEqual(value, {
    name: "Ayesha Rahman",
    email: "ayesha@example.com",
    message: "I would like to help with your next blood drive.",
  });
});

test("validateContactInput reports each invalid field", () => {
  const { errors } = validateContactInput({
    name: "A",
    email: "not-an-email",
    message: "too short",
  });

  assert.ok(errors.name);
  assert.ok(errors.email);
  assert.ok(errors.message);
});

test("validateContactInput rejects missing or non-string fields", () => {
  const { errors } = validateContactInput({
    name: 42,
    email: ["a@b.co"],
    message: null,
  });

  assert.ok(errors.name);
  assert.ok(errors.email);
  assert.ok(errors.message);
});

test("validateContactInput rejects a message over the length limit", () => {
  const { errors } = validateContactInput({
    name: "Valid Name",
    email: "valid@example.com",
    message: "x".repeat(2001),
  });

  assert.ok(errors.message);
  assert.equal(errors.name, undefined);
  assert.equal(errors.email, undefined);
});

// --- HTTP -----------------------------------------------------------------

test("POST /api/contacts rejects an invalid body with 400 and field errors", async () => {
  const res = await fetch(`${baseUrl}/api/contacts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "", email: "nope", message: "short" }),
  });
  const body = await res.json();

  assert.equal(res.status, 400);
  assert.equal(typeof body.message, "string");
  assert.ok(body.errors.name);
  assert.ok(body.errors.email);
  assert.ok(body.errors.message);
});

test("POST /api/contacts rejects a non-object body with 400", async () => {
  const res = await fetch(`${baseUrl}/api/contacts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(["not", "an", "object"]),
  });
  assert.equal(res.status, 400);
});

test(
  "POST /api/contacts saves only the whitelisted fields",
  { skip: !isDbConfigured() && "MONGODB_URI is not configured" },
  async () => {
    const res = await fetch(`${baseUrl}/api/contacts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "  Contact Tester  ",
        email: "  Contact.Test@Example.com ",
        message: "  Hello! I would like to volunteer for the next blood drive.  ",
        role: "admin",
        isAdmin: true,
        createdAt: "2000-01-01",
      }),
    });
    const body = await res.json();

    assert.equal(res.status, 201, JSON.stringify(body));
    assert.equal(body.message, "Thanks! Your message has been sent.");
    assert.ok(ObjectId.isValid(body.id));

    const db = await getDB();
    try {
      const doc = await db
        .collection(CONTACTS_COLLECTION)
        .findOne({ _id: new ObjectId(body.id) });

      assert.ok(doc, "contact document should exist");
      assert.deepEqual(Object.keys(doc).sort(), [
        "_id",
        "createdAt",
        "email",
        "message",
        "name",
      ]);
      assert.equal(doc.name, "Contact Tester");
      assert.equal(doc.email, "contact.test@example.com");
      assert.equal(
        doc.message,
        "Hello! I would like to volunteer for the next blood drive.",
      );
      assert.ok(doc.createdAt instanceof Date);
      assert.notEqual(doc.createdAt.getFullYear(), 2000);
    } finally {
      await db
        .collection(CONTACTS_COLLECTION)
        .deleteOne({ _id: new ObjectId(body.id) });
    }
  },
);

test(
  "POST /api/contacts rejects an over-long message without saving it",
  { skip: !isDbConfigured() && "MONGODB_URI is not configured" },
  async () => {
    const marker = `over-limit-${Date.now()}`;
    const res = await fetch(`${baseUrl}/api/contacts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: marker,
        email: "valid@example.com",
        message: "x".repeat(2001),
      }),
    });
    assert.equal(res.status, 400);

    const db = await getDB();
    const count = await db
      .collection(CONTACTS_COLLECTION)
      .countDocuments({ name: marker });
    assert.equal(count, 0);
  },
);
