import { Router } from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { me } from "./controller.js";

const router = Router();

// GET /api/auth/me — returns the user behind the Bearer token.
// The client uses it to confirm that the Express API accepts its JWT.
router.get("/me", verifyToken, me);

export default router;
