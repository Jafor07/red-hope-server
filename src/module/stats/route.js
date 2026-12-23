import { Router } from "express";
import { databaseMiddleware } from "../../middleware/databaseMiddleware.js";
import { requireRole } from "../../middleware/requireRole.js";
import { verifyToken } from "../../middleware/verifyToken.js";
import { chart, stats } from "./controller.js";

const router = Router();

router.get("/", verifyToken, requireRole("admin", "volunteer"), databaseMiddleware, stats);
router.get("/chart", verifyToken, requireRole("admin", "volunteer"), databaseMiddleware, chart);

export default router;
