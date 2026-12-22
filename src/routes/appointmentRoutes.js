import { Router } from "express";
import {
  createAppointment,
  listAppointments,
  getAppointment,
  deleteAppointment,
  deleteAllAppointments,
  runReminders,
} from "../controllers/appointmentController.js";
import {
  validateBody,
  createAppointmentSchema,
} from "../middleware/validateRequest.js";

const router = Router();

router.post("/", validateBody(createAppointmentSchema), createAppointment);
router.get("/", listAppointments);
router.get("/:id", getAppointment);
router.delete("/:id", deleteAppointment);
router.delete("/", deleteAllAppointments);

export default router;

/** Separate mount for the reminder worker endpoint */
export function registerReminderRoute(app) {
  app.post("/api/run-reminders", runReminders);
  app.get("/api/run-reminders", runReminders);
}
