import { timingSafeEqual } from "node:crypto";
/**
 * HTTP handlers for appointment endpoints.
 */

import * as appointmentService from "../services/appointmentService.js";
import { checkAndSendReminders } from "../services/reminderService.js";
import { logger } from "../utils/logger.js";

export async function createAppointment(req, res, next) {
  try {
    const { name, email, appointment_time, message, reminder_lead_minutes } =
      req.validated;

    const id = await appointmentService.createAppointment({
      name,
      email,
      appointmentTime: appointment_time,
      message,
      reminderLeadMinutes: reminder_lead_minutes,
    });

    res.status(201).json({
      success: true,
      message: "Appointment booked successfully",
      data: { id },
      // Back-compat with old frontend that reads `id` at top level
      id,
    });
  } catch (err) {
    next(err);
  }
}

export async function listAppointments(req, res, next) {
  try {
    const appointments = await appointmentService.listAppointments();
    res.json({
      success: true,
      appointments,
      data: appointments,
    });
  } catch (err) {
    next(err);
  }
}

export async function getAppointment(req, res, next) {
  try {
    const appt = await appointmentService.getAppointmentById(req.params.id);
    if (!appt) {
      return res.status(404).json({
        success: false,
        message: "Appointment not found",
      });
    }
    res.json({ success: true, data: appt, appointment: appt });
  } catch (err) {
    next(err);
  }
}

export async function deleteAppointment(req, res, next) {
  try {
    await appointmentService.deleteAppointment(req.params.id);
    res.json({ success: true, message: "Appointment deleted." });
  } catch (err) {
    next(err);
  }
}

export async function deleteAllAppointments(req, res, next) {
  try {
    const count = await appointmentService.deleteAllAppointments();
    res.json({
      success: true,
      message: `Deleted ${count} appointment(s).`,
      data: { count },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Secure trigger for external cron / manual runs.
 * Protect with CRON_SECRET via X-Cron-Secret header when configured.
 */
export async function runReminders(req, res, next) {
  try {
    const secret = process.env.CRON_SECRET || "";
    const provided = req.get("x-cron-secret") || "";
    const valid = secret && provided && Buffer.byteLength(secret) === Buffer.byteLength(provided) && timingSafeEqual(Buffer.from(provided), Buffer.from(secret));
    if (!valid) return res.status(401).json({ success: false, message: "Unauthorized" });

    const result = await checkAndSendReminders();
    logger.info("run-reminders completed", result);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}
