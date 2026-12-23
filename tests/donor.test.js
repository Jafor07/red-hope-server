import test from "node:test";
import assert from "node:assert/strict";
import { ObjectId } from "mongodb";
import {
  parseDonorSearchQuery,
  searchActiveDonors,
  serializePublicDonor,
} from "../src/module/donor/model.js";
import { getDB, isDbConfigured, closeDB } from "../src/config/db.js";

const baseUrl = process.env.TEST_BASE_URL || "http://localhost:5000";

test("parseDonorSearchQuery validates blood group, location and pagination", () => {
  assert.deepEqual(parseDonorSearchQuery({}), {
    errors: {},
    value: { bloodGroup: "", district: "", upazila: "", page: 1, limit: 10 },
  });
  assert.deepEqual(parseDonorSearchQuery({ bloodGroup: "O+", district: "Dhaka", upazila: "Savar", page: "2", limit: "5" }).errors, {});
  assert.ok(parseDonorSearchQuery({ bloodGroup: "Z+" }).errors.bloodGroup);
  assert.ok(parseDonorSearchQuery({ district: "Unknown" }).errors.district);
  assert.ok(parseDonorSearchQuery({ upazila: "Savar" }).errors.upazila);
  assert.ok(parseDonorSearchQuery({ district: "Dhaka", upazila: "Patiya" }).errors.upazila);
  assert.ok(parseDonorSearchQuery({ page: "0" }).errors.page);
  assert.ok(parseDonorSearchQuery({ limit: "11" }).errors.limit);
});

test("serializePublicDonor hides email and account/private fields", () => {
  const donor = serializePublicDonor({
    _id: new ObjectId(),
    name: "Public Donor",
    email: "private@example.com",
    image: "https://example.com/avatar.png",
    bloodGroup: "A+",
    district: "Dhaka",
    upazila: "Savar",
    role: "donor",
    status: "active",
  });
  assert.equal(donor.email, undefined);
  assert.equal(donor.role, undefined);
  assert.equal(donor.status, undefined);
  assert.deepEqual(Object.keys(donor).sort(), ["bloodGroup", "district", "id", "image", "name", "upazila"]);
});

test("searchActiveDonors applies active donor and public filters", async () => {
  const expectedFilter = { role: "donor", status: "active", bloodGroup: "O+", district: "Dhaka", upazila: "Savar" };
  const db = { collection(name) {
    assert.equal(name, "user");
    return {
      async countDocuments(filter) { assert.deepEqual(filter, expectedFilter); return 1; },
      find(filter) {
        assert.deepEqual(filter, expectedFilter);
        return { sort() { return this; }, skip() { return this; }, limit() { return this; }, async toArray() { return [{ _id: new ObjectId(), name: "O Donor", bloodGroup: "O+", district: "Dhaka", upazila: "Savar", image: "" }]; } };
      },
    };
  } };
  const result = await searchActiveDonors(db, { bloodGroup: "O+", district: "Dhaka", upazila: "Savar", page: 1, limit: 10 });
  assert.equal(result.total, 1);
  assert.equal(result.data[0].name, "O Donor");
  assert.equal(result.data[0].email, undefined);
});

test("public donor search route works without a token and rejects bad input", async () => {
  const good = await fetch(`${baseUrl}/api/donors/search?bloodGroup=O%2B&district=Dhaka&page=1&limit=10`);
  assert.equal(good.status, 200);
  const body = await good.json();
  assert.deepEqual(Object.keys(body).sort(), ["data", "page", "total", "totalPages"]);
  for (const donor of body.data) {
    assert.equal(donor.email, undefined);
    assert.equal(donor.role, undefined);
    assert.equal(donor.status, undefined);
  }

  const bad = await fetch(`${baseUrl}/api/donors/search?page=0&limit=11&bloodGroup=Z%2B`);
  assert.equal(bad.status, 400);
});

test("live donor search includes only active donor accounts", { skip: !isDbConfigured() && "MONGODB_URI is not configured" }, async () => {
  const db = await getDB();
  const stamp = `test-p8-${Date.now()}`;
  const id = new ObjectId();
  try {
    await db.collection("user").insertOne({ _id: id, name: "Phase Eight Donor", email: `${stamp}@example.com`, image: "", role: "donor", status: "active", bloodGroup: "AB+", district: "Dhaka", upazila: "Savar", createdAt: new Date(), updatedAt: new Date() });
    const result = await searchActiveDonors(db, { bloodGroup: "AB+", district: "Dhaka", upazila: "Savar", page: 1, limit: 10 });
    assert.equal(result.data.some((donor) => donor.id === id.toString()), true);
    assert.equal(result.data[0].email, undefined);
  } finally {
    await db.collection("user").deleteMany({ email: `${stamp}@example.com` });
    await closeDB();
  }
});
