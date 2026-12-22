/**
 * Zod-based request validation middleware factory.
 */

import { z } from "zod";

const ALLOWED_LEADS = [1, 2, 5, 10, 15, 30, 60];

export const createAppointmentSchema = z.object({
  name: z
    .string({ required_error: "Name is required" })
    .trim()
    .min(1, "Name is required")
    .max(120, "Name is too long"),
  email: z
    .string({ required_error: "Email is required" })
    .trim()
    .email("Invalid email address")
    .max(254),
  appointment_time: z
    .string({ required_error: "Appointment time is required" })
    .trim()
    .min(1, "Appointment time is required"),
  message: z.string().trim().max(1000).optional().default(""),
  reminder_lead_minutes: z
    .union([z.number(), z.string()])
    .optional()
    .transform((v) => {
      const n = Number(v ?? 1);
      return ALLOWED_LEADS.includes(n) ? n : 1;
    }),
});

/**
 * Validate body against a Zod schema. On failure returns 400 with details.
 */
export function validateBody(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body ?? {});
    if (!result.success) {
      const message = result.error.errors
        .map((e) => e.message)
        .filter(Boolean)
        .join("; ") || "Validation failed";
      return res.status(400).json({
        success: false,
        message,
        errors: result.error.errors.map((e) => ({
          path: e.path.join("."),
          message: e.message,
        })),
      });
    }
    req.validated = result.data;
    next();
  };
}
