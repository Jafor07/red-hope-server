import {
  changeUserRole,
  changeUserStatus,
  listUsers,
  parseUserListQuery,
  validateRoleBody,
  validateStatusBody,
} from "./model.js";

export async function getUsers(req, res) {
  const { errors, value } = parseUserListQuery(req.query);
  if (Object.keys(errors).length) {
    return res.status(400).json({ message: "Please check the query parameters.", errors });
  }
  return res.json(await listUsers(req.db, value));
}

export async function updateUserStatus(req, res) {
  const { errors, value } = validateStatusBody(req.body);
  if (Object.keys(errors).length) {
    return res.status(400).json({ message: "Please check the request body.", errors });
  }

  const result = await changeUserStatus(req.db, req.params.id, value, req.user);
  if (result.outcome === "bad_id") return res.status(400).json({ message: "Invalid user id" });
  if (result.outcome === "own_account") return res.status(403).json({ message: "You cannot block or change your own account status." });
  if (result.outcome === "not_found") return res.status(404).json({ message: "User not found" });
  return res.json({ message: "User status updated.", user: result.user });
}

export async function updateUserRole(req, res) {
  const { errors, value } = validateRoleBody(req.body);
  if (Object.keys(errors).length) {
    return res.status(400).json({ message: "Please check the request body.", errors });
  }

  const result = await changeUserRole(req.db, req.params.id, value, req.user);
  if (result.outcome === "bad_id") return res.status(400).json({ message: "Invalid user id" });
  if (result.outcome === "own_account") return res.status(403).json({ message: "You cannot change your own role." });
  if (result.outcome === "not_found") return res.status(404).json({ message: "User not found" });
  return res.json({ message: "User role updated.", user: result.user });
}
