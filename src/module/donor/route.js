import { Router } from "express";
import { databaseMiddleware } from "../../middleware/databaseMiddleware.js";
import { searchDonors } from "./controller.js";

const router = Router();
router.get("/search", databaseMiddleware, searchDonors);

export default router;
