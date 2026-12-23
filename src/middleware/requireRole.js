/**
 * Role and account-status guards. Always use them after `verifyToken`, which
 * loads `req.user` from the database.
 *
 *   router.get("/", verifyToken, requireRole("admin", "volunteer"), handler);
 *   router.post("/", verifyToken, requireActive, handler);
 */

function ensureVerified(req, res) {
  if (!req.user) {
    res.status(401).json({ message: "Please log in again" });
    return false;
  }
  return true;
}

export const requireRole =
  (...roles) =>
  (req, res, next) => {
    if (!ensureVerified(req, res)) return;
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ message: "Not allowed" });
    }
    return next();
  };

export function requireActive(req, res, next) {
  if (!ensureVerified(req, res)) return;
  if (req.user.status !== "active") {
    return res.status(403).json({ message: "Your account is blocked" });
  }
  return next();
}
