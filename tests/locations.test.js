import test from "node:test";
import assert from "node:assert/strict";
import {
  districts,
  getUpazilasByDistrictName,
  isValidDistrictUpazila,
} from "../src/lib/locations.js";

test("locations data loads 64 districts with English names", () => {
  assert.equal(districts.length, 64);
  assert.ok(districts.some((district) => district.name === "Dhaka"));
  assert.ok(districts.some((district) => district.name === "Chattogram"));
  assert.ok(districts.every((district) => typeof district.id === "string"));
});

test("getUpazilasByDistrictName returns the upazilas of a district", () => {
  const dhaka = getUpazilasByDistrictName("Dhaka").map((item) => item.name);
  assert.ok(dhaka.includes("Savar"));
  assert.ok(dhaka.includes("Dhamrai"));
  assert.ok(!dhaka.includes("Patiya"));
});

test("isValidDistrictUpazila accepts real pairs and trims whitespace", () => {
  assert.equal(isValidDistrictUpazila("Chattogram", "Patiya"), true);
  assert.equal(isValidDistrictUpazila("  Dhaka ", " Savar "), true);
});

test("isValidDistrictUpazila rejects mismatched, unknown or non-string pairs", () => {
  assert.equal(isValidDistrictUpazila("Dhaka", "Patiya"), false);
  assert.equal(isValidDistrictUpazila("Atlantis", "Savar"), false);
  assert.equal(isValidDistrictUpazila("Dhaka", ""), false);
  assert.equal(isValidDistrictUpazila("Dhaka", null), false);
  assert.equal(isValidDistrictUpazila(undefined, "Savar"), false);
});

test("getUpazilasByDistrictName returns an empty list for an unknown district", () => {
  assert.deepEqual(getUpazilasByDistrictName("Atlantis"), []);
  assert.deepEqual(getUpazilasByDistrictName(""), []);
});
