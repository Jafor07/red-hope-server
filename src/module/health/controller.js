import { getDB, isDbConfigured } from "../../config/db.js";

/**
 * Reports whether the API is up and whether MongoDB is reachable.
 * Returns no credentials and no raw error messages.
 */
export async function getHealth(req, res) {
  const checkedAt = new Date().toISOString();
  const base = { service: "red-hope-server", checkedAt };

  if (!isDbConfigured()) {
    return res.json({
      ...base,
      status: "degraded",
      database: "not_configured",
    });
  }

  try {
    const db = await getDB();
    await db.command({ ping: 1 });
    return res.json({ ...base, status: "ok", database: "connected" });
  } catch {
    return res.status(503).json({
      ...base,
      status: "error",
      database: "unreachable",
    });
  }
}
