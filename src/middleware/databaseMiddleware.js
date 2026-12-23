import { getDB, isDbConfigured } from "../config/db.js";

/**
 * Attaches the MongoDB database handle to req.db for database-backed modules.
 * Routes that need the database mount this middleware.
 */
export async function databaseMiddleware(req, res, next) {
  if (!isDbConfigured()) {
    return res.status(503).json({ message: "Database is not configured" });
  }

  try {
    req.db = await getDB();
    return next();
  } catch (error) {
    return next(error);
  }
}
