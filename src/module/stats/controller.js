import { getDashboardStats, getRequestChart } from "./model.js";

export async function stats(req, res) {
  return res.json(await getDashboardStats(req.db));
}

export async function chart(req, res) {
  const range = String(req.query.range || "daily").trim();
  if (!["daily", "weekly", "monthly"].includes(range)) {
    return res.status(400).json({
      message: "Please check the query parameters.",
      errors: { range: "Range must be daily, weekly or monthly." },
    });
  }
  return res.json({ data: await getRequestChart(req.db, range), range });
}
