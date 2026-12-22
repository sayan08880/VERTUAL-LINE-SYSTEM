/**
 * Express application factory.
 */

import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import cors from "cors";
import compression from "compression";
import helmet from "helmet";
import rateLimit from "express-rate-limit";

import appointmentRoutes, {
  registerReminderRoute,
} from "./routes/appointmentRoutes.js";
import healthRoutes from "./routes/healthRoutes.js";
import {
  errorHandler,
  notFoundHandler,
} from "./middleware/errorHandler.js";
import { logger } from "./utils/logger.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(__dirname, "../public");

export function createApp() {
  const app = express();

  if (process.env.RENDER) app.set("trust proxy", 1);
  app.use(compression());

  // Security headers
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
          fontSrc: ["'self'", "https://fonts.gstatic.com"],
          scriptSrc: ["'self'"],
          imgSrc: ["'self'", "data:"],
          connectSrc: ["'self'", "https://*.onrender.com"],
        },
      },
    })
  );

  const allowedOrigins = (process.env.CORS_ORIGIN || "").split(",").map((v) => v.trim()).filter(Boolean);
  app.use(cors({ origin(origin, callback) {
    if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error("Origin not allowed by CORS"));
  }}));
  app.use(express.json({ limit: "32kb" }));
  app.use(express.urlencoded({ extended: false }));

  // Rate limiting – general API
  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 200,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: "Too many requests, please try again later." },
  });

  // Stricter limit on booking endpoint
  const createLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: "Too many booking attempts. Please wait." },
  });

  app.use("/api", apiLimiter);
  app.use("/api/appointments", (req, res, next) => {
    if (req.method === "POST") return createLimiter(req, res, next);
    next();
  });

  // Static frontend
  app.use(express.static(publicDir));

  // API routes
  app.use("/api/appointments", appointmentRoutes);
  registerReminderRoute(app);
  app.use("/health", healthRoutes);

  // SPA-style fallback: serve index for root
  app.get("/", (req, res) => {
    res.sendFile(path.join(publicDir, "index.html"));
  });

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export default createApp;
