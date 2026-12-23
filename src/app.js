import express from "express";
import cors from "cors";
import healthRoutes from "./module/health/route.js";
import authRoutes from "./module/auth/route.js";
import contactRoutes from "./module/contact/route.js";
import donationRequestRoutes from "./module/donationRequest/route.js";
import { notFoundHandler, errorHandler } from "./middleware/errorHandler.js";

const app = express();

// The browser only talks to the Express API from the client origin
// (CLIENT_URL must match BETTER_AUTH_URL on the client, without a trailing slash).
const allowedOrigin = process.env.CLIENT_URL || "http://localhost:3000";

app.disable("x-powered-by");
app.use(cors({ origin: allowedOrigin }));
app.use(express.json({ limit: "1mb" }));

app.get("/", (req, res) => {
  res.json({
    name: "RoktoSetu API",
    service: "red-hope-server",
    status: "running",
  });
});

app.use("/api/health", healthRoutes);

app.use("/api/auth", authRoutes);
app.use("/api/contacts", contactRoutes);
app.use("/api/donation-requests", donationRequestRoutes);

// Later phases mount users, stats and fundings under /api here.

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
