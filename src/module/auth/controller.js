/**
 * GET /api/auth/me
 * `req.user` was loaded from MongoDB by verifyToken after the JWT check.
 */
export function me(req, res) {
  const { id, name, email, role, status } = req.user;
  res.json({ user: { id, name, email, role, status } });
}
