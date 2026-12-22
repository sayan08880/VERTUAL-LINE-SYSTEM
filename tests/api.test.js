/**
 * HTTP-level tests with mocked services.
 */

import { jest } from "@jest/globals";
import request from "supertest";

jest.unstable_mockModule("../src/services/appointmentService.js", () => ({
  createAppointment: jest.fn().mockResolvedValue("new-id-123"),
  listAppointments: jest.fn().mockResolvedValue([
    {
      id: "a1",
      name: "Alice",
      email: "a@example.com",
      appointment_time: "2026-12-20T10:30",
      reminder_sent: false,
    },
  ]),
  getAppointmentById: jest.fn().mockImplementation(async (id) =>
    id === "a1"
      ? { id: "a1", name: "Alice", email: "a@example.com" }
      : null
  ),
  deleteAppointment: jest.fn().mockResolvedValue(undefined),
  deleteAllAppointments: jest.fn().mockResolvedValue(2),
  getPendingAppointments: jest.fn().mockResolvedValue([]),
  claimReminder: jest.fn(),
  releaseReminderClaim: jest.fn(),
  markReminderSent: jest.fn(),
}));

jest.unstable_mockModule("../src/services/reminderService.js", () => ({
  checkAndSendReminders: jest.fn().mockResolvedValue({
    checked: 0,
    sent: 0,
    failed: 0,
  }),
}));

// Prevent scheduler from starting
process.env.DISABLE_INTERNAL_SCHEDULER = "true";
process.env.CRON_SECRET = "test-cron-secret";
process.env.NODE_ENV = "test";

const { createApp } = await import("../src/app.js");
const appointmentService = await import("../src/services/appointmentService.js");
const reminderService = await import("../src/services/reminderService.js");

const app = createApp();

describe("API endpoints", () => {
  test("GET /health returns ok", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
  });

  test("POST /api/appointments creates appointment", async () => {
    const future = new Date(Date.now() + 3600_000);
    const iso = future.toISOString().slice(0, 16);

    const res = await request(app)
      .post("/api/appointments")
      .send({
        name: "Bob",
        email: "bob@example.com",
        appointment_time: iso,
        reminder_lead_minutes: 5,
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.id).toBe("new-id-123");
    expect(appointmentService.createAppointment).toHaveBeenCalled();
  });

  test("POST /api/appointments rejects invalid email", async () => {
    const res = await request(app)
      .post("/api/appointments")
      .send({
        name: "Bob",
        email: "bad",
        appointment_time: "2026-12-20T10:30",
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  test("POST /api/appointments rejects missing fields", async () => {
    const res = await request(app)
      .post("/api/appointments")
      .send({ name: "Only name" });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  test("GET /api/appointments lists appointments", async () => {
    const res = await request(app).get("/api/appointments");
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.appointments).toHaveLength(1);
  });

  test("GET /api/appointments/:id returns one", async () => {
    const res = await request(app).get("/api/appointments/a1");
    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe("Alice");
  });

  test("GET /api/appointments/:id 404", async () => {
    const res = await request(app).get("/api/appointments/missing");
    expect(res.status).toBe(404);
  });

  test("DELETE /api/appointments/:id", async () => {
    const res = await request(app).delete("/api/appointments/a1");
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  test("DELETE /api/appointments clears all", async () => {
    const res = await request(app).delete("/api/appointments");
    expect(res.status).toBe(200);
    expect(res.body.message).toMatch(/Deleted 2/);
  });

  test("POST /api/run-reminders unauthorized without secret", async () => {
    const res = await request(app).post("/api/run-reminders");
    expect(res.status).toBe(401);
  });

  test("POST /api/run-reminders with correct secret", async () => {
    const res = await request(app)
      .post("/api/run-reminders")
      .set("X-Cron-Secret", "test-cron-secret");

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(reminderService.checkAndSendReminders).toHaveBeenCalled();
  });
});
