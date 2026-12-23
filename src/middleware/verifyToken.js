import { createRemoteJWKSet, jwtVerify } from "jose";
import { ObjectId } from "mongodb";
import { getDB, isDbConfigured } from "../config/db.js";

let jwks;
let jwksUrl;

/**
 * Verifies the Better Auth JWT sent as `Authorization: Bearer <token>`.
 *
 * 1. The signature, issuer and audience are checked against the client's
 *    public JWKS (`<CLIENT_URL>/api/auth/jwks`). The Express server never
 *    holds the signing secret.
 * 2. The role and status are then read fresh from MongoDB on every request,
 *    so blocking a user or changing a role takes effect immediately instead
 *    of waiting for the token to expire.
 *
 * Anything the browser claims about role, status or user id is ignored.
 */
export async function verifyToken(req, res, next) {
  const header = req.headers.authorization || "";
  const [scheme, token] = header.split(" ");
  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({ message: "Please log in again" });
  }

  const url = (process.env.CLIENT_URL || "").replace(/\/+$/, "");
  if (!url) {
    return res.status(500).json({ message: "Authentication is not configured" });
  }

  let payload;
  try {
    if (!jwks || jwksUrl !== url) {
      jwksUrl = url;
      jwks = createRemoteJWKSet(new URL(`${url}/api/auth/jwks`));
    }
    ({ payload } = await jwtVerify(token, jwks, {
      issuer: url,
      audience: url,
    }));
  } catch (error) {
    // Expired, tampered, wrong issuer/audience, or the JWKS is unreachable.
    const code = error?.code || error?.name || "JWT_INVALID";
    return res.status(401).json({
      message: "Please log in again",
      code,
    });
  }

  // Don't let a malformed `sub` crash ObjectId creation.
  if (typeof payload.sub !== "string" || !ObjectId.isValid(payload.sub)) {
    return res.status(401).json({ message: "Please log in again" });
  }

  if (!isDbConfigured()) {
    return res.status(503).json({
      message: "Database is not configured",
      code: "DATABASE_NOT_CONFIGURED",
    });
  }

  let user;
  try {
    const db = await getDB();
    user = await db
      .collection("user")
      .findOne(
        { _id: new ObjectId(payload.sub) },
        { projection: { name: 1, email: 1, role: 1, status: 1 } },
      );
  } catch (error) {
    return next(error);
  }

  if (!user) {
    return res.status(401).json({
      message: "Account not found",
      code: "ACCOUNT_NOT_FOUND",
    });
  }

  const { name, email, role, status } = user;
  req.user = { id: payload.sub, name, email, role, status };
  return next();
}
