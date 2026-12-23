import test from "node:test";
import assert from "node:assert/strict";
import "dotenv/config";
import { ObjectId } from "mongodb";
import app from "../src/app.js";
import { closeDB, getDB, isDbConfigured } from "../src/config/db.js";
import {
  BLOOD_GROUPS,
  FORM_FIELDS,
  REQUEST_LIMITS,
  REQUESTS_COLLECTION,
  changeRequestStatus,
  deleteRequest,
  donateToRequest,
  editRequest,
  getRequestById,
  insertRequest,
  isValidRequestId,
  listPendingRequests,
  listRequestsByRequester,
  parseListQuery,
  parsePublicListQuery,
  pickFormFields,
  validateRequestInput,
  validateStatusUpdate,
} from "../src/module/donationRequest/model.js";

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

function validInput(overrides = {}) {
  return {
    recipientName: "  Rahim   Uddin ",
    recipientDistrict: "Dhaka",
    recipientUpazila: "Savar",
    hospitalName: " Dhaka Medical College Hospital ",
    address: "  Zahir Raihan Rd, Dhaka ",
    bloodGroup: "O+",
    donationDate: "2026-12-30",
    donationTime: "09:30",
    message:
      "  Need O+ blood for an urgent surgery.\r\nPlease contact the hospital desk.  ",
    ...overrides,
  };
}

test("validateRequestInput accepts a valid request and normalises it", () => {
  const { errors, value } = validateRequestInput({
    ...validInput(),
    requesterId: "attacker",
    requesterName: "Forged Name",
    requesterEmail: "forged@example.com",
    status: "done",
    donorId: "attacker",
    donorName: "Forged Donor",
    donorEmail: "donor@example.com",
    isAdmin: true,
    createdAt: "2000-01-01",
  });

  assert.deepEqual(errors, {});
  assert.deepEqual(value, {
    recipientName: "Rahim Uddin",
    recipientDistrict: "Dhaka",
    recipientUpazila: "Savar",
    hospitalName: "Dhaka Medical College Hospital",
    address: "Zahir Raihan Rd, Dhaka",
    bloodGroup: "O+",
    donationDate: "2026-12-30",
    donationTime: "09:30",
    message: "Need O+ blood for an urgent surgery.\nPlease contact the hospital desk.",
  });
  assert.deepEqual(Object.keys(value).sort(), [...FORM_FIELDS].sort());
});

test("pickFormFields copies only the whitelisted form fields", () => {
  const picked = pickFormFields({
    recipientName: "Rahim",
    status: "done",
    donorId: "x",
    requesterId: "x",
    role: "admin",
    unknownField: 1,
  });
  assert.deepEqual(picked, { recipientName: "Rahim" });
});

test("validateRequestInput reports every invalid field", () => {
  const { errors } = validateRequestInput({
    recipientName: "A",
    recipientDistrict: "Dhaka",
    recipientUpazila: "Patiya",
    hospitalName: "X",
    address: "abc",
    bloodGroup: "C+",
    donationDate: "2026-02-30",
    donationTime: "24:00",
    message: "too short",
  });

  assert.ok(errors.recipientName);
  assert.ok(errors.recipientUpazila);
  assert.equal(errors.recipientDistrict, undefined);
  assert.ok(errors.hospitalName);
  assert.ok(errors.address);
  assert.ok(errors.bloodGroup);
  assert.ok(errors.donationDate);
  assert.ok(errors.donationTime);
  assert.ok(errors.message);
});

test("validateRequestInput rejects missing, non-string and non-object input", () => {
  for (const body of [null, undefined, "text", 42, ["a", "b"]]) {
    const { errors } = validateRequestInput(body);
    for (const field of FORM_FIELDS) {
      assert.ok(errors[field], `${field} should be reported for ${JSON.stringify(body)}`);
    }
  }

  const { errors } = validateRequestInput({
    recipientName: 42,
    recipientDistrict: ["Dhaka"],
    recipientUpazila: null,
    hospitalName: { name: "Hospital" },
    address: false,
    bloodGroup: 1,
    donationDate: 20261230,
    donationTime: null,
    message: ["help"],
  });
  for (const field of FORM_FIELDS) {
    assert.ok(errors[field], `${field} should reject non-strings`);
  }
});

test("validateRequestInput requires a real district/upazila pair", () => {
  const wrongPair = validateRequestInput(
    validInput({ recipientDistrict: "Dhaka", recipientUpazila: "Patiya" }),
  );
  assert.ok(wrongPair.errors.recipientUpazila);
  assert.equal(wrongPair.errors.recipientDistrict, undefined);

  const unknownDistrict = validateRequestInput(
    validInput({ recipientDistrict: "Atlantis", recipientUpazila: "Savar" }),
  );
  assert.ok(unknownDistrict.errors.recipientDistrict);
  assert.ok(unknownDistrict.errors.recipientUpazila);

  const okPair = validateRequestInput(
    validInput({ recipientDistrict: "Chattogram", recipientUpazila: "Patiya" }),
  );
  assert.deepEqual(okPair.errors, {});
});

test("validateRequestInput accepts only real calendar dates in a sane range", () => {
  const check = (donationDate) =>
    validateRequestInput(validInput({ donationDate })).errors.donationDate;

  assert.equal(check("2028-02-29"), undefined);
  assert.equal(check("2026-12-31"), undefined);
  assert.ok(check("2027-02-29"));
  assert.ok(check("2026-13-01"));
  assert.ok(check("2026-00-10"));
  assert.ok(check("2026-12-32"));
  assert.ok(check("30-12-2026"));
  assert.ok(check("1999-12-31"));
  assert.ok(check("2101-01-01"));
  assert.ok(check(""));
});

test("validateRequestInput accepts only 24-hour HH:mm times", () => {
  const check = (donationTime) =>
    validateRequestInput(validInput({ donationTime })).errors.donationTime;

  assert.equal(check("00:00"), undefined);
  assert.equal(check("09:05"), undefined);
  assert.equal(check("23:59"), undefined);
  assert.ok(check("24:00"));
  assert.ok(check("9:30"));
  assert.ok(check("23:60"));
  assert.ok(check("12:5"));
  assert.ok(check("noon"));
  assert.ok(check(""));
});

test("validateRequestInput accepts all eight blood groups and rejects others", () => {
  for (const bloodGroup of BLOOD_GROUPS) {
    assert.deepEqual(
      validateRequestInput(validInput({ bloodGroup })).errors,
      {},
      bloodGroup,
    );
  }
  for (const bloodGroup of ["C+", "o+", "O", "A++", ""]) {
    assert.ok(
      validateRequestInput(validInput({ bloodGroup })).errors.bloodGroup,
      bloodGroup,
    );
  }
});

test("validateRequestInput enforces the length limits", () => {
  const at = (field, length) =>
    validateRequestInput(validInput({ [field]: "x".repeat(length) })).errors[field];

  assert.equal(at("recipientName", REQUEST_LIMITS.recipientNameMax), undefined);
  assert.ok(at("recipientName", REQUEST_LIMITS.recipientNameMax + 1));

  assert.equal(at("hospitalName", REQUEST_LIMITS.hospitalNameMax), undefined);
  assert.ok(at("hospitalName", REQUEST_LIMITS.hospitalNameMax + 1));

  assert.equal(at("address", REQUEST_LIMITS.addressMax), undefined);
  assert.ok(at("address", REQUEST_LIMITS.addressMax + 1));

  assert.equal(at("message", REQUEST_LIMITS.messageMax), undefined);
  assert.ok(at("message", REQUEST_LIMITS.messageMax + 1));
  assert.ok(at("message", REQUEST_LIMITS.messageMin - 1));
});

test("validateStatusUpdate accepts only done or canceled", () => {
  assert.deepEqual(validateStatusUpdate({ status: "done" }), {
    errors: {},
    value: { status: "done" },
  });
  assert.deepEqual(validateStatusUpdate({ status: " canceled ", role: "admin" }), {
    errors: {},
    value: { status: "canceled" },
  });

  for (const body of [
    { status: "pending" },
    { status: "inprogress" },
    { status: "" },
    { status: "DONE" },
    {},
    null,
    { status: ["done"] },
  ]) {
    const result = validateStatusUpdate(body);
    assert.ok(result.errors.status, JSON.stringify(body));
    assert.equal(result.value, null);
  }
});

test("parsePublicListQuery applies defaults and rejects bad pagination", () => {
  assert.deepEqual(parsePublicListQuery({}), {
    errors: {},
    value: { page: 1, limit: 10 },
  });
  assert.deepEqual(parsePublicListQuery({ page: "2", limit: "3" }), {
    errors: {},
    value: { page: 2, limit: 3 },
  });
  assert.ok(parsePublicListQuery({ page: "0" }).errors.page);
  assert.ok(parsePublicListQuery({ limit: "11" }).errors.limit);
  assert.deepEqual(parsePublicListQuery({ status: "done" }).errors, {});
});

test("parseListQuery applies defaults and validates page, limit and status", () => {
  assert.deepEqual(parseListQuery({}), {
    errors: {},
    value: { page: 1, limit: 10, status: null },
  });
  assert.deepEqual(parseListQuery(undefined), {
    errors: {},
    value: { page: 1, limit: 10, status: null },
  });
  assert.deepEqual(parseListQuery({ page: "2", limit: "3", status: "inprogress" }), {
    errors: {},
    value: { page: 2, limit: 3, status: "inprogress" },
  });
  assert.deepEqual(parseListQuery({ status: "" }), {
    errors: {},
    value: { page: 1, limit: 10, status: null },
  });

  assert.ok(parseListQuery({ page: "0" }).errors.page);
  assert.ok(parseListQuery({ page: "-1" }).errors.page);
  assert.ok(parseListQuery({ page: "abc" }).errors.page);
  assert.ok(parseListQuery({ page: "1.5" }).errors.page);
  assert.ok(parseListQuery({ page: ["1", "2"] }).errors.page);
  assert.ok(parseListQuery({ limit: "0" }).errors.limit);
  assert.ok(parseListQuery({ limit: "11" }).errors.limit);
  assert.ok(parseListQuery({ status: "deleted" }).errors.status);
});

test("isValidRequestId accepts 24 hex characters only", () => {
  assert.equal(isValidRequestId("65f000000000000000000001"), true);
  assert.equal(isValidRequestId("65F000000000000000000001"), true);
  assert.equal(isValidRequestId("65f00000000000000000000"), false);
  assert.equal(isValidRequestId("zzzzzzzzzzzzzzzzzzzzzzzz"), false);
  assert.equal(isValidRequestId(new ObjectId().toString() + "x"), false);
  assert.equal(isValidRequestId(123), false);
  assert.equal(isValidRequestId(undefined), false);
});

// --- HTTP: every endpoint needs a valid token ------------------------------

test("donation request endpoints reject requests without a valid token", async () => {
  const id = new ObjectId().toString();
  const validBody = JSON.stringify(validInput());

  const calls = [
    ["POST", "/api/donation-requests", validBody],
    ["GET", "/api/donation-requests/mine"],
    ["GET", `/api/donation-requests/${id}`],
    ["PATCH", `/api/donation-requests/${id}`, validBody],
    ["DELETE", `/api/donation-requests/${id}`],
    ["PATCH", `/api/donation-requests/${id}/status`, JSON.stringify({ status: "done" })],
  ];

  for (const [method, path, body] of calls) {
    const noToken = await fetch(`${baseUrl}${path}`, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body,
    });
    assert.equal(noToken.status, 401, `${method} ${path} without token`);
    assert.equal((await noToken.json()).message, "Please log in again");

    const badToken = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        Authorization: "Bearer not-a-real-jwt",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body,
    });
    assert.equal(badToken.status, 401, `${method} ${path} with bad token`);
  }
});

test("Phase 6 public and donate routes have the correct public/protected behavior", async () => {
  const publicPath = "/api/donation-requests/public?page=1&limit=3";
  const publicRes = await fetch(`${baseUrl}${publicPath}`);
  assert.equal(publicRes.status, 200);

  const publicBody = await publicRes.json();
  assert.deepEqual(Object.keys(publicBody).sort(), ["data", "page", "total", "totalPages"]);
  for (const request of publicBody.data) {
    assert.equal(request.requesterEmail, undefined);
    assert.equal(request.address, undefined);
    assert.equal(request.message, undefined);
  }

  const badPublic = await fetch(`${baseUrl}/api/donation-requests/public?page=0&limit=11`);
  assert.equal(badPublic.status, 400);

  const id = new ObjectId().toString();
  const noToken = await fetch(`${baseUrl}/api/donation-requests/${id}/donate`, {
    method: "PATCH",
  });
  assert.equal(noToken.status, 401);

  const badToken = await fetch(`${baseUrl}/api/donation-requests/${id}/donate`, {
    method: "PATCH",
    headers: { Authorization: "Bearer not-a-real-jwt" },
  });
  assert.equal(badToken.status, 401);

  const badId = await fetch(`${baseUrl}/api/donation-requests/not-an-id/donate`, {
    method: "PATCH",
  });
  assert.equal(badId.status, 401);
});

const runId = `test-p5-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
let userCounter = 0;

function fakeUser(overrides = {}) {
  userCounter += 1;
  return {
    id: `${runId}-user-${userCounter}`,
    name: `Test User ${userCounter}`,
    email: `test.user.${userCounter}@example.com`,
    role: "donor",
    status: "active",
    ...overrides,
  };
}

async function cleanupTestRequests() {
  if (!isDbConfigured()) return;
  const db = await getDB();
  await db
    .collection(REQUESTS_COLLECTION)
    .deleteMany({ requesterId: { $regex: `^${runId}` } });
}

test(
  "insertRequest stores server-controlled requester, status and donor fields",
  { skip: !isDbConfigured() && "MONGODB_URI is not configured" },
  async () => {
    const db = await getDB();
    try {
      const owner = fakeUser({ name: "Owner Person", email: "owner@example.com" });
      const { errors, value } = validateRequestInput(
        pickFormFields({
          ...validInput(),
          requesterId: "attacker",
          requesterName: "Forged Requester",
          requesterEmail: "forged@example.com",
          status: "done",
          donorId: "attacker",
          donorName: "Forged Donor",
          donorEmail: "donor@example.com",
          role: "admin",
        }),
      );
      assert.deepEqual(errors, {});

      const request = await insertRequest(db, owner, value);

      assert.ok(isValidRequestId(request.id));
      assert.equal(request.requesterId, owner.id);
      assert.equal(request.requesterName, "Owner Person");
      assert.equal(request.requesterEmail, "owner@example.com");
      assert.equal(request.status, "pending");
      assert.equal(request.donorId, null);
      assert.equal(request.donorName, null);
      assert.equal(request.donorEmail, null);
      assert.equal(request.recipientName, "Rahim Uddin");
      assert.equal(request.recipientDistrict, "Dhaka");
      assert.equal(request.recipientUpazila, "Savar");
      assert.equal(request.donationDate, "2026-12-30");
      assert.equal(request.donationTime, "09:30");
      assert.equal(typeof request.createdAt, "string");

      const doc = await db
        .collection(REQUESTS_COLLECTION)
        .findOne({ _id: new ObjectId(request.id) });
      assert.ok(doc);
      assert.ok(doc.createdAt instanceof Date);
      assert.ok(doc.updatedAt instanceof Date);
      assert.equal(doc.requesterId, owner.id);
      assert.equal(doc.status, "pending");
      assert.equal(doc.isAdmin, undefined);
      assert.equal(doc.requesterEmail, "owner@example.com");
    } finally {
      await cleanupTestRequests();
    }
  },
);

test(
  "getRequestById returns the request or null",
  { skip: !isDbConfigured() && "MONGODB_URI is not configured" },
  async () => {
    const db = await getDB();
    try {
      const owner = fakeUser();
      const created = await insertRequest(db, owner, validateRequestInput(validInput()).value);

      const found = await getRequestById(db, created.id);
      assert.equal(found.id, created.id);
      assert.equal(found.recipientName, "Rahim Uddin");

      assert.equal(await getRequestById(db, new ObjectId().toString()), null);
      assert.equal(await getRequestById(db, "not-an-id"), null);
    } finally {
      await cleanupTestRequests();
    }
  },
);

test(
  "listRequestsByRequester returns only own requests with filter and pagination",
  { skip: !isDbConfigured() && "MONGODB_URI is not configured" },
  async () => {
    const db = await getDB();
    try {
      const owner = fakeUser();
      const other = fakeUser();
      const value = validateRequestInput(validInput()).value;

      // 12 requests for the owner, spaced by time so newest-first is clear.
      const ownerDocs = Array.from({ length: 12 }, (_, index) => ({
        requesterId: owner.id,
        requesterName: owner.name,
        requesterEmail: owner.email,
        ...value,
        recipientName: `Recipient ${String(index + 1).padStart(2, "0")}`,
        status: index === 0 ? "done" : index === 1 ? "canceled" : "pending",
        donorId: null,
        donorName: null,
        donorEmail: null,
        createdAt: new Date(Date.now() - (12 - index) * 60000),
        updatedAt: new Date(Date.now() - (12 - index) * 60000),
      }));
      await db.collection(REQUESTS_COLLECTION).insertMany(ownerDocs);
      await insertRequest(db, other, value);

      const page1 = await listRequestsByRequester(db, owner.id, {});
      assert.equal(page1.total, 12);
      assert.equal(page1.page, 1);
      assert.equal(page1.totalPages, 2);
      assert.equal(page1.data.length, 10);
      assert.equal(page1.data[0].recipientName, "Recipient 12");
      assert.equal(page1.data[9].recipientName, "Recipient 03");
      assert.ok(page1.data.every((item) => item.requesterId === owner.id));

      const page2 = await listRequestsByRequester(db, owner.id, { page: 2 });
      assert.equal(page2.total, 12);
      assert.equal(page2.page, 2);
      assert.equal(page2.totalPages, 2);
      assert.deepEqual(
        page2.data.map((item) => item.recipientName),
        ["Recipient 02", "Recipient 01"],
      );

      const recentThree = await listRequestsByRequester(db, owner.id, { limit: 3 });
      assert.equal(recentThree.data.length, 3);
      assert.equal(recentThree.total, 12);
      assert.equal(recentThree.totalPages, 4);

      const doneOnly = await listRequestsByRequester(db, owner.id, { status: "done" });
      assert.equal(doneOnly.total, 1);
      assert.equal(doneOnly.data[0].recipientName, "Recipient 01");
      assert.equal(doneOnly.data[0].status, "done");

      const canceled = await listRequestsByRequester(db, owner.id, { status: "canceled" });
      assert.equal(canceled.total, 1);
      assert.equal(canceled.data[0].recipientName, "Recipient 02");

      const inprogress = await listRequestsByRequester(db, owner.id, { status: "inprogress" });
      assert.equal(inprogress.total, 0);
      assert.equal(inprogress.totalPages, 0);
      assert.deepEqual(inprogress.data, []);

      const otherList = await listRequestsByRequester(db, other.id, {});
      assert.equal(otherList.total, 1);
      assert.equal(otherList.data[0].requesterId, other.id);
    } finally {
      await cleanupTestRequests();
    }
  },
);

test(
  "listPendingRequests returns only pending requests in the public shape",
  { skip: !isDbConfigured() && "MONGODB_URI is not configured" },
  async () => {
    const db = await getDB();
    try {
      const owner = fakeUser({ name: "Public Owner", email: "public.owner@example.com" });
      const value = validateRequestInput(validInput()).value;

      const pending = await insertRequest(db, owner, value);
      const done = await insertRequest(db, owner, value);
      await db.collection(REQUESTS_COLLECTION).updateOne(
        { _id: new ObjectId(done.id) },
        { $set: { status: "done" } },
      );

      const result = await listPendingRequests(db, { page: 1, limit: 10 });
      const found = result.data.find((item) => item.id === pending.id);

      assert.ok(found);
      assert.equal(result.data.some((item) => item.id === done.id), false);
      assert.equal(found.requesterEmail, undefined);
      assert.equal(found.address, undefined);
      assert.equal(found.message, undefined);
      assert.equal(found.donorEmail, undefined);
      assert.deepEqual(Object.keys(found).sort(), [
        "bloodGroup",
        "createdAt",
        "donationDate",
        "donationTime",
        "id",
        "recipientDistrict",
        "recipientName",
        "recipientUpazila",
      ]);
    } finally {
      await cleanupTestRequests();
    }
  },
);

test(
  "donateToRequest rejects owners and allows exactly one active donor",
  { skip: !isDbConfigured() && "MONGODB_URI is not configured" },
  async () => {
    const db = await getDB();
    try {
      const owner = fakeUser({ role: "donor", name: "Request Owner" });
      const donorA = fakeUser({ role: "donor", name: "Donor A", email: "donor.a@example.com" });
      const donorB = fakeUser({ role: "volunteer", name: "Donor B", email: "donor.b@example.com" });
      const created = await insertRequest(
        db,
        owner,
        validateRequestInput(validInput()).value,
      );

      const byOwner = await donateToRequest(db, created.id, owner);
      assert.equal(byOwner.outcome, "own_request");

      const first = await donateToRequest(db, created.id, donorA);
      assert.equal(first.outcome, "ok");
      assert.equal(first.request.status, "inprogress");
      assert.equal(first.request.donorId, donorA.id);
      assert.equal(first.request.donorName, "Donor A");
      assert.equal(first.request.donorEmail, "donor.a@example.com");

      const second = await donateToRequest(db, created.id, donorB);
      assert.equal(second.outcome, "not_pending");

      const stored = await getRequestById(db, created.id);
      assert.equal(stored.status, "inprogress");
      assert.equal(stored.donorId, donorA.id);

      const missing = await donateToRequest(db, new ObjectId().toString(), donorB);
      assert.equal(missing.outcome, "not_found");
    } finally {
      await cleanupTestRequests();
    }
  },
);

test(
  "editRequest lets only the owner or an admin change form fields",
  { skip: !isDbConfigured() && "MONGODB_URI is not configured" },
  async () => {
    const db = await getDB();
    try {
      const owner = fakeUser({ role: "donor" });
      const otherDonor = fakeUser({ role: "donor" });
      const otherVolunteer = fakeUser({ role: "volunteer" });
      const admin = fakeUser({ role: "admin" });

      const created = await insertRequest(
        db,
        owner,
        validateRequestInput(validInput()).value,
      );
      // Pretend the request later became in progress with a donor.
      await db.collection(REQUESTS_COLLECTION).updateOne(
        { _id: new ObjectId(created.id) },
        {
          $set: {
            status: "inprogress",
            donorId: otherDonor.id,
            donorName: otherDonor.name,
            donorEmail: otherDonor.email,
          },
        },
      );

      const edits = validateRequestInput(
        validInput({
          recipientName: "Updated Recipient",
          bloodGroup: "AB-",
          recipientDistrict: "Chattogram",
          recipientUpazila: "Patiya",
        }),
      ).value;

      const denied = await editRequest(db, created.id, otherDonor, edits);
      assert.equal(denied.outcome, "forbidden");

      const deniedVolunteer = await editRequest(db, created.id, otherVolunteer, edits);
      assert.equal(deniedVolunteer.outcome, "forbidden");

      const unchanged = await getRequestById(db, created.id);
      assert.equal(unchanged.recipientName, "Rahim Uddin");

      const byOwner = await editRequest(db, created.id, owner, edits);
      assert.equal(byOwner.outcome, "ok");
      assert.equal(byOwner.request.recipientName, "Updated Recipient");
      assert.equal(byOwner.request.bloodGroup, "AB-");
      assert.equal(byOwner.request.recipientDistrict, "Chattogram");
      assert.equal(byOwner.request.recipientUpazila, "Patiya");
      // Server-controlled fields are untouched by an edit.
      assert.equal(byOwner.request.requesterId, owner.id);
      assert.equal(byOwner.request.requesterName, owner.name);
      assert.equal(byOwner.request.status, "inprogress");
      assert.equal(byOwner.request.donorId, otherDonor.id);
      assert.equal(byOwner.request.donorName, otherDonor.name);
      assert.equal(byOwner.request.donorEmail, otherDonor.email);

      const adminEdits = validateRequestInput(
        validInput({ recipientName: "Admin Edit" }),
      ).value;
      const byAdmin = await editRequest(db, created.id, admin, adminEdits);
      assert.equal(byAdmin.outcome, "ok");
      assert.equal(byAdmin.request.recipientName, "Admin Edit");
      assert.equal(byAdmin.request.requesterId, owner.id);

      const missing = await editRequest(
        db,
        new ObjectId().toString(),
        admin,
        adminEdits,
      );
      assert.equal(missing.outcome, "not_found");
    } finally {
      await cleanupTestRequests();
    }
  },
);

test(
  "deleteRequest lets only the owner or an admin remove a request",
  { skip: !isDbConfigured() && "MONGODB_URI is not configured" },
  async () => {
    const db = await getDB();
    try {
      const owner = fakeUser({ role: "donor" });
      const otherDonor = fakeUser({ role: "donor" });
      const admin = fakeUser({ role: "admin" });
      const value = validateRequestInput(validInput()).value;

      const first = await insertRequest(db, owner, value);
      const second = await insertRequest(db, owner, value);

      const denied = await deleteRequest(db, first.id, otherDonor);
      assert.equal(denied.outcome, "forbidden");
      assert.ok(await getRequestById(db, first.id));

      const byOwner = await deleteRequest(db, first.id, owner);
      assert.equal(byOwner.outcome, "ok");
      assert.equal(await getRequestById(db, first.id), null);

      const byAdmin = await deleteRequest(db, second.id, admin);
      assert.equal(byAdmin.outcome, "ok");
      assert.equal(await getRequestById(db, second.id), null);

      const missing = await deleteRequest(db, new ObjectId().toString(), admin);
      assert.equal(missing.outcome, "not_found");
    } finally {
      await cleanupTestRequests();
    }
  },
);

test(
  "changeRequestStatus follows the pending -> inprogress -> done/canceled flow and roles",
  { skip: !isDbConfigured() && "MONGODB_URI is not configured" },
  async () => {
    const db = await getDB();
    const collection = db.collection(REQUESTS_COLLECTION);
    try {
      const owner = fakeUser({ role: "donor" });
      const otherDonor = fakeUser({ role: "donor" });
      const volunteer = fakeUser({ role: "volunteer" });
      const admin = fakeUser({ role: "admin" });
      const value = validateRequestInput(validInput()).value;

      const ownerRequest = await insertRequest(db, owner, value);
      const otherRequest = await insertRequest(db, otherDonor, value);
      const thirdRequest = await insertRequest(db, otherDonor, value);

      // pending -> done/canceled is not allowed.
      const fromPending = await changeRequestStatus(db, ownerRequest.id, owner, "done");
      assert.equal(fromPending.outcome, "not_inprogress");
      assert.equal(fromPending.status, "pending");

      // Move them to in progress with a donor, like the Donate action will.
      const donorInfo = {
        status: "inprogress",
        donorId: otherDonor.id,
        donorName: otherDonor.name,
        donorEmail: otherDonor.email,
        updatedAt: new Date(Date.now() - 1000),
      };
      await collection.updateMany(
        { _id: { $in: [ownerRequest, otherRequest, thirdRequest].map((r) => new ObjectId(r.id)) } },
        { $set: donorInfo },
      );

      // A different donor cannot change someone else's request status.
      const stranger = await changeRequestStatus(db, otherRequest.id, owner, "canceled");
      assert.equal(stranger.outcome, "forbidden");

      // Owner marks their own in-progress request as done.
      const ownerDone = await changeRequestStatus(db, ownerRequest.id, owner, "done");
      assert.equal(ownerDone.outcome, "ok");
      assert.equal(ownerDone.request.status, "done");
      assert.equal(ownerDone.request.donorId, otherDonor.id);
      assert.equal(ownerDone.request.donorName, otherDonor.name);
      assert.ok(new Date(ownerDone.request.updatedAt) > donorInfo.updatedAt);

      // done is final: no further status changes, even by an admin.
      const afterDone = await changeRequestStatus(db, ownerRequest.id, admin, "canceled");
      assert.equal(afterDone.outcome, "not_inprogress");

      // A volunteer can change any in-progress request to canceled.
      const byVolunteer = await changeRequestStatus(db, otherRequest.id, volunteer, "canceled");
      assert.equal(byVolunteer.outcome, "ok");
      assert.equal(byVolunteer.request.status, "canceled");
      assert.equal(byVolunteer.request.requesterId, otherDonor.id);

      // canceled is final too.
      const afterCanceled = await changeRequestStatus(db, otherRequest.id, otherDonor, "done");
      assert.equal(afterCanceled.outcome, "not_inprogress");
      assert.equal(afterCanceled.status, "canceled");

      // An admin can change the status of someone else's request.
      const byAdmin = await changeRequestStatus(db, thirdRequest.id, admin, "done");
      assert.equal(byAdmin.outcome, "ok");
      assert.equal(byAdmin.request.status, "done");

      const missing = await changeRequestStatus(
        db,
        new ObjectId().toString(),
        admin,
        "done",
      );
      assert.equal(missing.outcome, "not_found");
    } finally {
      await cleanupTestRequests();
    }
  },
);
