import { Router } from "express";
import { databaseMiddleware } from "../../middleware/databaseMiddleware.js";
import { requireRole } from "../../middleware/requireRole.js";
import { verifyToken } from "../../middleware/verifyToken.js";
import { getUsers, updateUserRole, updateUserStatus } from "./controller.js";

const router = Router();

router.get("/", verifyToken, requireRole("admin"), databaseMiddleware, getUsers);
router.patch("/:id/status", verifyToken, requireRole("admin"), databaseMiddleware, updateUserStatus);
router.patch("/:id/role", verifyToken, requireRole("admin"), databaseMiddleware, updateUserRole);

export default router;
