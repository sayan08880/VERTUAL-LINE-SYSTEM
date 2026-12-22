/**
 * Core reminder logic: find due appointments, claim, send email, handle failures.
 */

import {
  getPendingAppointments,
  claimReminder,
  releaseReminderClaim,
} from "./appointmentService.js";
import { sendAppointmentReminder } from "./emailService.js";
import { parseAppointmentTime, now } from "../utils/dateUtils.js";
import { logger } from "../utils/logger.js";

const DEFAULT_LEAD = 1;

/**
 * Check all pending appointments and send due reminders.
 * Safe against concurrent runners via Firestore transactions.
 *
 * @returns {Promise<{ checked: number, sent: number, failed: number }>}
 */
export async function checkAndSendReminders() {
  let pending;
  try {
    pending = await getPendingAppointments();
  } catch (err) {
    logger.error("Failed to load pending appointments", { error: String(err) });
    throw err;
  }

  const current = now();
  let sent = 0;
  let failed = 0;

  for (const appt of pending) {
    const rawTime = appt.appointment_time_iso || appt.appointment_time;
    const apptTime = parseAppointmentTime(rawTime) ||
      (appt.appointment_time_iso ? new Date(appt.appointment_time_iso) : null);

    if (!apptTime || Number.isNaN(apptTime.getTime())) {
      logger.warn("Skipping malformed appointment", { id: appt.id });
      continue;
    }

    let lead = Number(appt.reminder_lead_minutes);
    if (!Number.isFinite(lead) || lead < 0) lead = DEFAULT_LEAD;

    const sendAt = new Date(apptTime.getTime() - lead * 60 * 1000);

    if (current < sendAt) {
      continue; // not yet due
    }

    // Atomically claim so only one worker sends
    let claimed = false;
    try {
      claimed = await claimReminder(appt.id);
    } catch (err) {
      logger.error("Claim failed", { id: appt.id, error: String(err) });
      failed += 1;
      continue;
    }

    if (!claimed) {
      // Another instance already claimed / sent
      continue;
    }

    try {
      await sendAppointmentReminder({
        name: appt.name,
        recipient: appt.email,
        appointmentTime: apptTime,
        customMessage: appt.message || "",
      });
      sent += 1;
      logger.info("Reminder delivered", {
        id: appt.id,
        email: appt.email,
      });
    } catch (err) {
      failed += 1;
      logger.error("Email send failed – releasing claim", {
        id: appt.id,
        email: appt.email,
        error: String(err),
      });
      try {
        await releaseReminderClaim(appt.id);
      } catch (releaseErr) {
        logger.error("Failed to release claim", {
          id: appt.id,
          error: String(releaseErr),
        });
      }
    }
  }

  return { checked: pending.length, sent, failed };
}
