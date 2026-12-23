import { ObjectId } from "mongodb";
import { districts, isValidDistrictUpazila } from "../../lib/locations.js";

/**
 * Donation requests: validation, ownership rules and database access.
 *
 * Collection: donationRequests
 *   {
 *     requesterId, requesterName, requesterEmail,
 *     recipientName, recipientDistrict, recipientUpazila,
 *     hospitalName, address, bloodGroup,
 *     donationDate ("YYYY-MM-DD"), donationTime ("HH:mm"), message,
 *     status ("pending" | "inprogress" | "done" | "canceled"),
 *     donorId, donorName, donorEmail,
 *     createdAt, updatedAt
 *   }
 *
 * Security notes:
 * - On create and edit only the form fields in FORM_FIELDS are read from the
 *   request body. The server always sets requester, status and donor fields.
 * - Status can only go pending -> inprogress (donate, Phase 6) -> done or
 *   canceled. Nothing else.
 * - Ownership rules are part of the database filter, so two racing requests
 *   can never both win.
 */
export const REQUESTS_COLLECTION = "donationRequests";

export const BLOOD_GROUPS = [
  "A+",
  "A-",
  "B+",
  "B-",
  "AB+",
  "AB-",
  "O+",
  "O-",
];

export const REQUEST_STATUSES = ["pending", "inprogress", "done", "canceled"];

/** Statuses a request can be moved to by the owner, a volunteer or an admin. */
export const STATUS_CHANGE_VALUES = ["done", "canceled"];

export const REQUEST_LIMITS = {
  recipientNameMin: 2,
  recipientNameMax: 80,
  hospitalNameMin: 2,
  hospitalNameMax: 120,
  addressMin: 5,
  addressMax: 200,
  messageMin: 10,
  messageMax: 1000,
  perPage: 10,
  maxPerPage: 10,
};

/** Body fields a client is allowed to send on create and edit. */
export const FORM_FIELDS = [
  "recipientName",
  "recipientDistrict",
  "recipientUpazila",
  "hospitalName",
  "address",
  "bloodGroup",
  "donationDate",
  "donationTime",
  "message",
];

const OBJECT_ID_PATTERN = /^[0-9a-fA-F]{24}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const MIN_DATE = "2000-01-01";
const MAX_DATE = "2100-12-31";
const POSITIVE_INT_PATTERN = /^[1-9]\d*$/;

function asObject(input) {
  return input && typeof input === "object" && !Array.isArray(input)
    ? input
    : {};
}

function cleanLine(value) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

function cleanBlock(value) {
  return typeof value === "string"
    ? value.replace(/\r\n?/g, "\n").trim()
    : "";
}

/** Copies only the whitelisted form fields out of a request body. */
export function pickFormFields(input) {
  const source = asObject(input);
  const picked = {};
  for (const field of FORM_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(source, field)) {
      picked[field] = source[field];
    }
  }
  return picked;
}

function isRealDate(value) {
  if (!DATE_PATTERN.test(value) || value < MIN_DATE || value > MAX_DATE) {
    return false;
  }
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function isValidRequestId(id) {
  return typeof id === "string" && OBJECT_ID_PATTERN.test(id);
}

/**
 * Validates and normalises the create / edit body on the server.
 * Returns `{ errors, value }` where `errors` maps field names to messages.
 */
export function validateRequestInput(input) {
  const source = asObject(input);

  const recipientName = cleanLine(source.recipientName);
  const recipientDistrict = cleanLine(source.recipientDistrict);
  const recipientUpazila = cleanLine(source.recipientUpazila);
  const hospitalName = cleanLine(source.hospitalName);
  const address = cleanLine(source.address);
  const bloodGroup = typeof source.bloodGroup === "string" ? source.bloodGroup.trim() : "";
  const donationDate =
    typeof source.donationDate === "string" ? source.donationDate.trim() : "";
  const donationTime =
    typeof source.donationTime === "string" ? source.donationTime.trim() : "";
  const message = cleanBlock(source.message);

  const errors = {};

  if (recipientName.length < REQUEST_LIMITS.recipientNameMin) {
    errors.recipientName = "Enter the recipient's name (at least 2 characters).";
  } else if (recipientName.length > REQUEST_LIMITS.recipientNameMax) {
    errors.recipientName = "Recipient name must be 80 characters or fewer.";
  }

  if (!recipientDistrict) {
    errors.recipientDistrict = "Select the recipient's district.";
  } else if (!districts.some((item) => item.name === recipientDistrict)) {
    errors.recipientDistrict = "Select a valid district.";
  }

  if (!recipientUpazila) {
    errors.recipientUpazila = "Select the recipient's upazila.";
  } else if (
    recipientDistrict &&
    !isValidDistrictUpazila(recipientDistrict, recipientUpazila)
  ) {
    errors.recipientUpazila = "Select a valid upazila for the recipient's district.";
  }

  if (hospitalName.length < REQUEST_LIMITS.hospitalNameMin) {
    errors.hospitalName = "Enter the hospital name (at least 2 characters).";
  } else if (hospitalName.length > REQUEST_LIMITS.hospitalNameMax) {
    errors.hospitalName = "Hospital name must be 120 characters or fewer.";
  }

  if (address.length < REQUEST_LIMITS.addressMin) {
    errors.address = "Enter the full address (at least 5 characters).";
  } else if (address.length > REQUEST_LIMITS.addressMax) {
    errors.address = "Address must be 200 characters or fewer.";
  }

  if (!BLOOD_GROUPS.includes(bloodGroup)) {
    errors.bloodGroup = "Select the required blood group.";
  }

  if (!donationDate) {
    errors.donationDate = "Choose the donation date.";
  } else if (!isRealDate(donationDate)) {
    errors.donationDate = "Choose a valid donation date (YYYY-MM-DD).";
  }

  if (!donationTime) {
    errors.donationTime = "Choose the donation time.";
  } else if (!TIME_PATTERN.test(donationTime)) {
    errors.donationTime = "Choose a valid donation time (HH:mm).";
  }

  if (message.length < REQUEST_LIMITS.messageMin) {
    errors.message = "Please write at least 10 characters about why blood is needed.";
  } else if (message.length > REQUEST_LIMITS.messageMax) {
    errors.message = "Message must be 1000 characters or fewer.";
  }

  return {
    errors,
    value: {
      recipientName,
      recipientDistrict,
      recipientUpazila,
      hospitalName,
      address,
      bloodGroup,
      donationDate,
      donationTime,
      message,
    },
  };
}

/** Validates the body of PATCH /:id/status (only "done" or "canceled"). */
export function validateStatusUpdate(input) {
  const source = asObject(input);
  const status = typeof source.status === "string" ? source.status.trim() : "";

  if (!STATUS_CHANGE_VALUES.includes(status)) {
    return {
      errors: { status: "Status can only be changed to done or canceled." },
      value: null,
    };
  }

  return { errors: {}, value: { status } };
}

/**
 * Parses `?page=&limit=&status=` for the "my requests" list.
 * page starts at 1, limit is 1..10 (default 10), status is optional.
 */
export function parseListQuery(query) {
  const source = asObject(query);
  const errors = {};
  let page = 1;
  let limit = REQUEST_LIMITS.perPage;
  let status = null;

  if (source.page !== undefined) {
    const raw = String(source.page).trim();
    if (!POSITIVE_INT_PATTERN.test(raw)) {
      errors.page = "Page must be a positive whole number.";
    } else {
      page = Number(raw);
    }
  }

  if (source.limit !== undefined) {
    const raw = String(source.limit).trim();
    if (
      !POSITIVE_INT_PATTERN.test(raw) ||
      Number(raw) > REQUEST_LIMITS.maxPerPage
    ) {
      errors.limit = `Limit must be a whole number from 1 to ${REQUEST_LIMITS.maxPerPage}.`;
    } else {
      limit = Number(raw);
    }
  }

  if (source.status !== undefined && source.status !== "") {
    const raw = String(source.status);
    if (!REQUEST_STATUSES.includes(raw)) {
      errors.status = "Status must be pending, inprogress, done or canceled.";
    } else {
      status = raw;
    }
  }

  return { errors, value: { page, limit, status } };
}

/**
 * Parses `?page=&limit=` for the public pending list.
 * page starts at 1, limit is 1..10 (default 10). The list only ever shows
 * pending requests, so there is no status parameter.
 */
export function parsePublicListQuery(query) {
  const source = asObject(query);
  const errors = {};
  let page = 1;
  let limit = REQUEST_LIMITS.perPage;

  if (source.page !== undefined) {
    const raw = String(source.page).trim();
    if (!POSITIVE_INT_PATTERN.test(raw)) {
      errors.page = "Page must be a positive whole number.";
    } else {
      page = Number(raw);
    }
  }

  if (source.limit !== undefined) {
    const raw = String(source.limit).trim();
    if (
      !POSITIVE_INT_PATTERN.test(raw) ||
      Number(raw) > REQUEST_LIMITS.maxPerPage
    ) {
      errors.limit = `Limit must be a whole number from 1 to ${REQUEST_LIMITS.maxPerPage}.`;
    } else {
      limit = Number(raw);
    }
  }

  return { errors, value: { page, limit } };
}

function toIso(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** Converts a database document into the JSON shape the API returns. */
export function serializeRequest(doc) {
  if (!doc) return null;
  return {
    id: doc._id.toString(),
    requesterId: doc.requesterId ?? null,
    requesterName: doc.requesterName ?? "",
    requesterEmail: doc.requesterEmail ?? "",
    recipientName: doc.recipientName ?? "",
    recipientDistrict: doc.recipientDistrict ?? "",
    recipientUpazila: doc.recipientUpazila ?? "",
    hospitalName: doc.hospitalName ?? "",
    address: doc.address ?? "",
    bloodGroup: doc.bloodGroup ?? "",
    donationDate: doc.donationDate ?? "",
    donationTime: doc.donationTime ?? "",
    message: doc.message ?? "",
    status: doc.status ?? "pending",
    donorId: doc.donorId ?? null,
    donorName: doc.donorName ?? null,
    donorEmail: doc.donorEmail ?? null,
    createdAt: toIso(doc.createdAt),
    updatedAt: toIso(doc.updatedAt),
  };
}

/**
 * Public shape for the pending list: only what the public page shows
 * (recipient, location, blood group, date, time). Emails, addresses, the
 * request message and donor information stay on logged-in endpoints.
 */
export function serializePublicRequest(doc) {
  if (!doc) return null;
  return {
    id: doc._id.toString(),
    recipientName: doc.recipientName ?? "",
    recipientDistrict: doc.recipientDistrict ?? "",
    recipientUpazila: doc.recipientUpazila ?? "",
    bloodGroup: doc.bloodGroup ?? "",
    donationDate: doc.donationDate ?? "",
    donationTime: doc.donationTime ?? "",
    createdAt: toIso(doc.createdAt),
  };
}

/**
 * Inserts a new request. Requester, status and donor fields always come from
 * the server side (`user` is the verified token user), never from the body.
 */
export async function insertRequest(db, user, fields) {
  const now = new Date();
  const doc = {
    requesterId: user.id,
    requesterName: user.name,
    requesterEmail: user.email,
    recipientName: fields.recipientName,
    recipientDistrict: fields.recipientDistrict,
    recipientUpazila: fields.recipientUpazila,
    hospitalName: fields.hospitalName,
    address: fields.address,
    bloodGroup: fields.bloodGroup,
    donationDate: fields.donationDate,
    donationTime: fields.donationTime,
    message: fields.message,
    status: "pending",
    donorId: null,
    donorName: null,
    donorEmail: null,
    createdAt: now,
    updatedAt: now,
  };

  const result = await db
    .collection(REQUESTS_COLLECTION)
    .insertOne(doc);
  return serializeRequest({ ...doc, _id: result.insertedId });
}

/** Requests created by one user, newest first, with optional status filter. */
export async function listRequestsByRequester(
  db,
  requesterId,
  { status = null, page = 1, limit = REQUEST_LIMITS.perPage } = {},
) {
  const collection = db.collection(REQUESTS_COLLECTION);
  const filter = { requesterId };
  if (status) filter.status = status;

  const total = await collection.countDocuments(filter);
  const totalPages = Math.ceil(total / limit);

  const docs = await collection
    .find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .skip((page - 1) * limit)
    .limit(limit)
    .toArray();

  return {
    data: docs.map(serializeRequest),
    total,
    page,
    totalPages,
  };
}

/**
 * Public pending list: only `status: "pending"` requests, newest first.
 * Returns `{ data, total, page, totalPages }` with the public shape above.
 */
export async function listPendingRequests(
  db,
  { page = 1, limit = REQUEST_LIMITS.perPage } = {},
) {
  const collection = db.collection(REQUESTS_COLLECTION);
  const filter = { status: "pending" };

  const total = await collection.countDocuments(filter);
  const totalPages = Math.ceil(total / limit);

  const docs = await collection
    .find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .skip((page - 1) * limit)
    .limit(limit)
    .toArray();

  return {
    data: docs.map(serializePublicRequest),
    total,
    page,
    totalPages,
  };
}

export async function listRequestsForStaff(db, { page, limit, status }) {
  const collection = db.collection(REQUESTS_COLLECTION);
  const filter = status ? { status } : {};
  const total = await collection.countDocuments(filter);
  const docs = await collection
    .find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .skip((page - 1) * limit)
    .limit(limit)
    .toArray();
  return {
    data: docs.map(serializeRequest),
    total,
    page,
    totalPages: Math.ceil(total / limit),
  };
}

export async function getRequestById(db, id) {
  if (!isValidRequestId(id)) return null;
  const doc = await db
    .collection(REQUESTS_COLLECTION)
    .findOne({ _id: new ObjectId(id) });
  return serializeRequest(doc);
}

/**
 * Accept a pending request as its donor (the only way pending -> inprogress).
 *
 * Any active user except the request's own requester can donate. The state
 * and ownership checks live in the update filter, so two donors racing for
 * the same request can never both win. Donor id, name and email always come
 * from the verified `user`, never from the request body.
 *
 * Returns `{ outcome: "ok", request }`, `"not_found"`, `"own_request"` or
 * `"not_pending"` (already taken, done or canceled).
 */
export async function donateToRequest(db, id, user) {
  const collection = db.collection(REQUESTS_COLLECTION);
  const _id = new ObjectId(id);

  const result = await collection.updateOne(
    { _id, status: "pending", requesterId: { $ne: user.id } },
    {
      $set: {
        status: "inprogress",
        donorId: user.id,
        donorName: user.name,
        donorEmail: user.email,
        updatedAt: new Date(),
      },
    },
  );

  if (result.modifiedCount === 1) {
    return { outcome: "ok", request: await getRequestById(db, id) };
  }

  const existing = await collection.findOne({ _id });
  if (!existing) return { outcome: "not_found" };
  if (existing.requesterId === user.id) return { outcome: "own_request" };
  return { outcome: "not_pending", status: existing.status };
}

/**
 * Edit: owner or admin only. The ownership condition is in the filter.
 * Returns `{ outcome: "ok", request }`, `"not_found"` or `"forbidden"`.
 */
export async function editRequest(db, id, user, fields) {
  const collection = db.collection(REQUESTS_COLLECTION);
  const _id = new ObjectId(id);
  const filter = { _id };
  if (user.role !== "admin") filter.requesterId = user.id;

  const updated = await collection.findOneAndUpdate(
    filter,
    { $set: { ...fields, updatedAt: new Date() } },
    { returnDocument: "after" },
  );
  if (updated) {
    return { outcome: "ok", request: serializeRequest(updated) };
  }

  const existing = await collection.findOne(
    { _id },
    { projection: { _id: 1 } },
  );
  return { outcome: existing ? "forbidden" : "not_found" };
}

/**
 * Delete: owner or admin only. The ownership condition is in the filter.
 * Returns `{ outcome: "ok" }`, `"not_found"` or `"forbidden"`.
 */
export async function deleteRequest(db, id, user) {
  const collection = db.collection(REQUESTS_COLLECTION);
  const _id = new ObjectId(id);
  const filter = { _id };
  if (user.role !== "admin") filter.requesterId = user.id;

  const result = await collection.deleteOne(filter);
  if (result.deletedCount === 1) {
    return { outcome: "ok" };
  }

  const existing = await collection.findOne(
    { _id },
    { projection: { _id: 1 } },
  );
  return { outcome: existing ? "forbidden" : "not_found" };
}

/**
 * Change status to "done" or "canceled".
 *
 * Allowed: the owner (any role), a volunteer or an admin.
 * Only an in-progress request can change, and only to done or canceled.
 *
 * The state and ownership checks live in the filter, so two racing calls
 * (for example the owner and a volunteer) cannot both change the status.
 */
export async function changeRequestStatus(db, id, user, nextStatus) {
  const collection = db.collection(REQUESTS_COLLECTION);
  const _id = new ObjectId(id);
  const filter = { _id, status: "inprogress" };
  // Volunteers and admins can change any request's status; donors only
  // their own (they are the owner).
  if (user.role === "donor") filter.requesterId = user.id;

  const updated = await collection.findOneAndUpdate(
    filter,
    { $set: { status: nextStatus, updatedAt: new Date() } },
    { returnDocument: "after" },
  );
  if (updated) {
    return { outcome: "ok", request: serializeRequest(updated) };
  }

  const existing = await collection.findOne({ _id });
  if (!existing) return { outcome: "not_found" };

  if (user.role === "donor" && existing.requesterId !== user.id) {
    return { outcome: "forbidden" };
  }

  return { outcome: "not_inprogress", status: existing.status };
}
