import { readFileSync } from "node:fs";

/**
 * Bangladesh district and upazila data (nuhil/bangladesh-geocode, English
 * names) used to validate addresses on the server.
 *
 * Rows are stored inside a `{ type: "table", data: [...] }` wrapper and all
 * ids are strings. The client keeps the same data in `src/data/`; both sides
 * save English names in MongoDB.
 */
function readTable(fileName) {
  const url = new URL(`../data/${fileName}`, import.meta.url);
  const parsed = JSON.parse(readFileSync(url, "utf8"));
  return parsed.find((item) => item.type === "table")?.data ?? [];
}

export const districts = readTable("districts.json")
  .map((row) => ({ id: String(row.id), name: row.name }))
  .sort((a, b) => a.name.localeCompare(b.name));

const upazilasByDistrictId = new Map();

for (const row of readTable("upazilas.json")) {
  const districtId = String(row.district_id);
  if (!upazilasByDistrictId.has(districtId)) {
    upazilasByDistrictId.set(districtId, []);
  }
  upazilasByDistrictId.get(districtId).push({
    id: String(row.id),
    name: row.name,
  });
}

for (const list of upazilasByDistrictId.values()) {
  list.sort((a, b) => a.name.localeCompare(b.name));
}

export function getUpazilasByDistrictName(districtName) {
  const district = districts.find((item) => item.name === districtName);
  if (!district) return [];
  return upazilasByDistrictId.get(district.id) ?? [];
}

/** Always validate district and upazila together. */
export function isValidDistrictUpazila(districtName, upazilaName) {
  if (typeof districtName !== "string" || typeof upazilaName !== "string") {
    return false;
  }
  const district = districtName.trim();
  const upazila = upazilaName.trim();
  return getUpazilasByDistrictName(district).some(
    (item) => item.name === upazila,
  );
}
