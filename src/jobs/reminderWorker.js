/**
 * Standalone reminder worker process.
 * Run with: npm run worker
 *
 * Use this when the web service should not run the scheduler
 * (multiple instances, or dedicated worker dyno).
 */

import "../env.js";
import { startReminderJob } from "./reminderJob.js";
import { logger } from "../utils/logger.js";

// Force enable even if DISABLE_INTERNAL_SCHEDULER is set for the web process
process.env.DISABLE_INTERNAL_SCHEDULER = "false";

logger.info("Starting standalone reminder worker…");

try {
  startReminderJob();
} catch (err) {
  logger.error("Worker failed to start", { error: String(err) });
  process.exit(1);
}

// Keep process alive
process.on("SIGINT", () => {
  logger.info("Worker shutting down");
  process.exit(0);
});
process.on("SIGTERM", () => {
  logger.info("Worker shutting down");
  process.exit(0);
});
