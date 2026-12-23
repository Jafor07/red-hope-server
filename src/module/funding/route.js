import { Router } from "express";
import { databaseMiddleware } from "../../middleware/databaseMiddleware.js";
import { verifyToken } from "../../middleware/verifyToken.js";
import { createCheckout, getFundings, verifyFunding } from "./controller.js";

const router = Router();

router.post("/checkout", verifyToken, databaseMiddleware, createCheckout);
router.post("/verify", verifyToken, databaseMiddleware, verifyFunding);
router.get("/", verifyToken, databaseMiddleware, getFundings);

export default router;
