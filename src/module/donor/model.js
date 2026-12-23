import { districts, isValidDistrictUpazila } from "../../lib/locations.js";

export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

function cleanString(value) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

export function parseDonorSearchQuery(query = {}) {
  const source = query && typeof query === "object" && !Array.isArray(query) ? query : {};
  const errors = {};

  let bloodGroup = "";
  if (source.bloodGroup !== undefined && String(source.bloodGroup).trim() !== "") {
    bloodGroup = cleanString(String(source.bloodGroup));
    if (!BLOOD_GROUPS.includes(bloodGroup)) errors.bloodGroup = "Blood group must be one of A+, A-, B+, B-, AB+, AB-, O+ or O-.";
  }

  let district = "";
  if (source.district !== undefined && String(source.district).trim() !== "") {
    district = cleanString(String(source.district));
    if (!districts.some((item) => item.name === district)) errors.district = "District must be a valid district.";
  }

  let upazila = "";
  if (source.upazila !== undefined && String(source.upazila).trim() !== "") {
    upazila = cleanString(String(source.upazila));
  }

  if (district && upazila && !isValidDistrictUpazila(district, upazila)) {
    errors.upazila = "Upazila does not belong to the selected district.";
  } else if (upazila && !district) {
    errors.upazila = "Select a district before selecting an upazila.";
  }

  let page = 1;
  const pageRaw = source.page === undefined ? "1" : String(source.page).trim();
  if (!/^\d+$/.test(pageRaw) || Number(pageRaw) < 1) errors.page = "Page must be a positive whole number.";
  else page = Number(pageRaw);

  let limit = 10;
  const limitRaw = source.limit === undefined ? "10" : String(source.limit).trim();
  if (!/^\d+$/.test(limitRaw) || Number(limitRaw) < 1 || Number(limitRaw) > 10) errors.limit = "Limit must be a whole number from 1 to 10.";
  else limit = Number(limitRaw);

  return { errors, value: { bloodGroup, district, upazila, page, limit } };
}

export function serializePublicDonor(doc) {
  if (!doc) return null;
  return {
    id: doc._id.toString(),
    name: doc.name || "",
    image: doc.image || "",
    bloodGroup: doc.bloodGroup || "",
    district: doc.district || "",
    upazila: doc.upazila || "",
  };
}

export async function searchActiveDonors(db, filters) {
  const collection = db.collection("user");
  const filter = { role: "donor", status: "active" };
  if (filters.bloodGroup) filter.bloodGroup = filters.bloodGroup;
  if (filters.district) filter.district = filters.district;
  if (filters.upazila) filter.upazila = filters.upazila;

  const total = await collection.countDocuments(filter);
  const docs = await collection
    .find(filter, { projection: { name: 1, image: 1, bloodGroup: 1, district: 1, upazila: 1 } })
    .sort({ createdAt: -1, _id: -1 })
    .skip((filters.page - 1) * filters.limit)
    .limit(filters.limit)
    .toArray();

  return {
    data: docs.map(serializePublicDonor),
    total,
    page: filters.page,
    totalPages: Math.ceil(total / filters.limit),
  };
}
