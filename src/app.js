import express from "express";
import cors from "cors";
import healthRoutes from "./module/health/route.js";
import authRoutes from "./module/auth/route.js";
import contactRoutes from "./module/contact/route.js";
import donationRequestRoutes from "./module/donationRequest/route.js";
import userRoutes from "./module/user/route.js";
import statsRoutes from "./module/stats/route.js";
import donorRoutes from "./module/donor/route.js";
import fundingRoutes from "./module/funding/route.js";
import { notFoundHandler, errorHandler } from "./middleware/errorHandler.js";

const app = express();

// The browser only talks to the Express API from the client origin
// (CLIENT_URL must match BETTER_AUTH_URL on the client, without a trailing slash).
const allowedOrigin = (process.env.CLIENT_URL || "http://localhost:3000").replace(/\/+$/, "");

const corsOptions = {
  origin: allowedOrigin,
  methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  optionsSuccessStatus: 204,
};

app.disable("x-powered-by");
app.use(cors(corsOptions));
app.options(/.*/, cors(corsOptions));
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
app.use("/api/users", userRoutes);
app.use("/api/stats", statsRoutes);
app.use("/api/donors", donorRoutes);
app.use("/api/fundings", fundingRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
