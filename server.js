/**
 * Application entry point.
 */

import "./src/env.js";
import { createApp } from "./src/app.js";
import { startReminderJob } from "./src/jobs/reminderJob.js";
import { verifyMailTransport } from "./src/config/email.js";
import { logger } from "./src/utils/logger.js";

const PORT = Number(process.env.PORT) || 5000;

const app = createApp();

const server = app.listen(PORT, "0.0.0.0", () => {
  logger.info(`Virtual Line System listening on port ${PORT}`);
  logger.info(`Environment: ${process.env.NODE_ENV || "development"}`);
  logger.info(`Timezone: ${process.env.TIMEZONE || "Asia/Kolkata"}`);

  // Non-blocking SMTP check so misconfiguration is visible in logs immediately
  try { verifyMailTransport(); } catch (err) { logger.error("Email provider configuration error", { error: String(err.message || err) }); }
});

// Render free services sleep after 15 idle minutes, which would stop reminders.
if (process.env.RENDER_EXTERNAL_URL && process.env.KEEP_AWAKE !== "false") {
  setInterval(() => {
    fetch(`${process.env.RENDER_EXTERNAL_URL}/health`, { signal: AbortSignal.timeout(20000) })
      .catch((err) => logger.warn("Keep-awake ping failed", { error: String(err) }));
  }, 10 * 60 * 1000).unref();
}

// Start in-process scheduler (no-op when DISABLE_INTERNAL_SCHEDULER=true)
try {
  startReminderJob();
} catch (err) {
  logger.error("Could not start background scheduler", { error: String(err) });
}

function shutdown(signal) {
  logger.info(`${signal} received – shutting down`);
  server.close(() => {
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000);
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
