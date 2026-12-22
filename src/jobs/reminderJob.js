/**
 * In-process scheduler using node-cron.
 * Disabled when DISABLE_INTERNAL_SCHEDULER=true (recommended for multi-instance
 * or free-tier hosts that sleep – use external cron hitting /api/run-reminders).
 */

import cron from "node-cron";
import { checkAndSendReminders } from "../services/reminderService.js";
import { logger } from "../utils/logger.js";

let task = null;

export function startReminderJob() {
  if (process.env.DISABLE_INTERNAL_SCHEDULER === "true") {
    logger.info("Internal scheduler disabled. Use an external cron for /api/run-reminders");
    return null;
  }

  if (task) {
    logger.info("Reminder job already running");
    return task;
  }

  // Every minute
  task = cron.schedule(
    "* * * * *",
    async () => {
      try {
        const result = await checkAndSendReminders();
        if (result.sent > 0 || result.failed > 0) {
          logger.info("Scheduled reminder run", result);
        }
      } catch (err) {
        logger.error("Scheduled reminder run failed", { error: String(err) });
      }
    },
    {
      scheduled: true,
      timezone: process.env.TIMEZONE || "Asia/Kolkata",
    }
  );

  logger.info("Background reminder job started (every 1 minute)");
  return task;
}

export function stopReminderJob() {
  if (task) {
    task.stop();
    task = null;
  }
}
