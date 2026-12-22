/**
 * Centralized error handler. Never leaks stack traces or credentials in production.
 */

import { logger } from "../utils/logger.js";

export function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    message: "Not found",
  });
}

export function errorHandler(err, req, res, next) {
  const status = err.status || err.statusCode || 500;
  const isProd = process.env.NODE_ENV === "production";

  logger.error("Request error", {
    path: req.path,
    method: req.method,
    status,
    message: err.message,
    code: err.code,
  });

  // Never expose internal details in production
  const message =
    status >= 500 && isProd
      ? "Internal server error"
      : err.message || "Internal server error";

  const body = {
    success: false,
    message,
  };

  if (!isProd && err.stack) {
    body.stack = err.stack;
  }

  res.status(status).json(body);
}
