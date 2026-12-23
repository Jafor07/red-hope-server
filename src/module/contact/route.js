import { Router } from "express";
import { databaseMiddleware } from "../../middleware/databaseMiddleware.js";
import { createContact } from "./controller.js";

const router = Router();

// Public: anyone can send a message from the home page contact form.
router.post("/", databaseMiddleware, createContact);

export default router;
