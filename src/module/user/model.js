import { ObjectId } from "mongodb";

export const ROLES = ["donor", "volunteer", "admin"];
export const STATUSES = ["active", "blocked"];

export function parseUserListQuery(query = {}) {
  const source = query || {};
  const errors = {};
  let page = 1;
  let limit = 10;

  const pageRaw = source.page === undefined ? "1" : String(source.page).trim();
  if (!/^\d+$/.test(pageRaw) || Number(pageRaw) < 1) {
    errors.page = "Page must be a positive whole number.";
  } else {
    page = Number(pageRaw);
  }

  const limitRaw = source.limit === undefined ? "10" : String(source.limit).trim();
  if (!/^\d+$/.test(limitRaw) || Number(limitRaw) < 1 || Number(limitRaw) > 10) {
    errors.limit = "Limit must be a whole number from 1 to 10.";
  } else {
    limit = Number(limitRaw);
  }

  let status = null;
  if (source.status !== undefined && String(source.status).trim() !== "") {
    status = String(source.status).trim();
    if (!STATUSES.includes(status)) errors.status = "Status must be active or blocked.";
  }

  return { errors, value: { page, limit, status } };
}

export function serializeUser(doc) {
  if (!doc) return null;
  return {
    id: doc._id.toString(),
    name: doc.name || "",
    email: doc.email || "",
    image: doc.image || "",
    role: doc.role || "donor",
    status: doc.status || "active",
    bloodGroup: doc.bloodGroup || null,
    district: doc.district || null,
    upazila: doc.upazila || null,
    createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : doc.createdAt || null,
  };
}

export async function listUsers(db, { page, limit, status }) {
  const filter = status ? { status } : {};
  const collection = db.collection("user");
  const total = await collection.countDocuments(filter);
  const docs = await collection
    .find(filter, { projection: { password: 0, accounts: 0 } })
    .sort({ createdAt: -1, _id: -1 })
    .skip((page - 1) * limit)
    .limit(limit)
    .toArray();

  return {
    data: docs.map(serializeUser),
    total,
    page,
    totalPages: Math.ceil(total / limit),
  };
}

export function validateStatusBody(body) {
  const status = typeof body?.status === "string" ? body.status.trim() : "";
  const errors = {};
  if (!STATUSES.includes(status)) errors.status = "Status must be active or blocked.";
  return { errors, value: STATUSES.includes(status) ? status : null };
}

export function validateRoleBody(body) {
  const role = typeof body?.role === "string" ? body.role.trim() : "";
  const errors = {};
  if (!ROLES.includes(role)) errors.role = "Role must be donor, volunteer or admin.";
  return { errors, value: ROLES.includes(role) ? role : null };
}

export async function changeUserStatus(db, id, status, admin) {
  if (!ObjectId.isValid(id)) return { outcome: "bad_id" };
  if (id === admin.id) return { outcome: "own_account" };

  const _id = new ObjectId(id);
  const result = await db.collection("user").updateOne(
    { _id },
    { $set: { status, updatedAt: new Date() } },
  );
  if (result.matchedCount === 0) return { outcome: "not_found" };
  if (result.modifiedCount === 0) {
    const existing = await db.collection("user").findOne({ _id });
    return { outcome: "ok", user: serializeUser(existing) };
  }
  const updated = await db.collection("user").findOne({ _id });
  return { outcome: "ok", user: serializeUser(updated) };
}

export async function changeUserRole(db, id, role, admin) {
  if (!ObjectId.isValid(id)) return { outcome: "bad_id" };
  if (id === admin.id) return { outcome: "own_account" };

  const _id = new ObjectId(id);
  const result = await db.collection("user").updateOne(
    { _id },
    { $set: { role, updatedAt: new Date() } },
  );
  if (result.matchedCount === 0) return { outcome: "not_found" };
  if (result.modifiedCount === 0) {
    const existing = await db.collection("user").findOne({ _id });
    return { outcome: "ok", user: serializeUser(existing) };
  }
  const updated = await db.collection("user").findOne({ _id });
  return { outcome: "ok", user: serializeUser(updated) };
}
