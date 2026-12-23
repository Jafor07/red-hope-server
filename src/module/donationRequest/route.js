import { Router } from "express";
import { requireActive } from "../../middleware/requireRole.js";
import { verifyToken } from "../../middleware/verifyToken.js";
import { databaseMiddleware } from "../../middleware/databaseMiddleware.js";
import {
  createRequest,
  getRequest,
  listMyRequests,
  removeRequest,
  updateRequest,
  updateRequestStatus,
} from "./controller.js";

const router = Router();

// /mine must be declared before /:id so "mine" is never read as an id.
router.get("/mine", verifyToken, databaseMiddleware, listMyRequests);

// Public pending list arrives in Phase 6 (GET /public, declared before /:id).

router.post(
  "/",
  verifyToken,
  requireActive,
  databaseMiddleware,
  createRequest,
);

router.get("/:id", verifyToken, databaseMiddleware, getRequest);

// Edit and delete: owner or admin (checked in the database filter).
router.patch("/:id", verifyToken, databaseMiddleware, updateRequest);
router.delete("/:id", verifyToken, databaseMiddleware, removeRequest);

// Done or canceled: owner, volunteer or admin, only from inprogress.
router.patch(
  "/:id/status",
  verifyToken,
  databaseMiddleware,
  updateRequestStatus,
);

export default router;
