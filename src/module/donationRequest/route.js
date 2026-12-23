import { Router } from "express";
import { requireActive, requireRole } from "../../middleware/requireRole.js";
import { verifyToken } from "../../middleware/verifyToken.js";
import { databaseMiddleware } from "../../middleware/databaseMiddleware.js";
import {
  createRequest,
  donateRequest,
  getRequest,
  listMyRequests,
  listPublicRequests,
  listAllRequests,
  removeRequest,
  updateRequest,
  updateRequestStatus,
} from "./controller.js";

const router = Router();

// /public and /mine are declared before /:id.
router.get("/public", databaseMiddleware, listPublicRequests);
router.get("/mine", verifyToken, databaseMiddleware, listMyRequests);
router.get("/", verifyToken, requireRole("admin", "volunteer"), databaseMiddleware, listAllRequests);

// Public pending list arrives in Phase 6 (GET /public, declared before /:id).

router.post(
  "/",
  verifyToken,
  requireActive,
  databaseMiddleware,
  createRequest,
);

router.get("/:id", verifyToken, databaseMiddleware, getRequest);

// Accept a pending request: active users only, never the requester.
router.patch(
  "/:id/donate",
  verifyToken,
  requireActive,
  databaseMiddleware,
  donateRequest,
);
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
