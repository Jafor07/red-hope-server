import { parseDonorSearchQuery, searchActiveDonors } from "./model.js";

export async function searchDonors(req, res) {
  const { errors, value } = parseDonorSearchQuery(req.query);
  if (Object.keys(errors).length) {
    return res.status(400).json({
      message: "Please check the search parameters.",
      errors,
    });
  }
  return res.json(await searchActiveDonors(req.db, value));
}
