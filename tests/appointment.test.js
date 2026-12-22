/**
 * Unit / integration-style tests with mocked Firebase and email.
 * Run: npm test
 */

import { jest } from "@jest/globals";

// Mock modules before importing the app pieces
const mockSet = jest.fn().mockResolvedValue(undefined);
const mockGet = jest.fn();
const mockDelete = jest.fn().mockResolvedValue(undefined);
const mockUpdate = jest.fn().mockResolvedValue(undefined);
const mockRunTransaction = jest.fn();
const mockOrderBy = jest.fn();
const mockWhere = jest.fn();
const mockCollection = jest.fn();

const mockDocRef = {
  id: "test-appt-id-001",
  set: mockSet,
  get: mockGet,
  delete: mockDelete,
  update: mockUpdate,
  ref: { delete: mockDelete },
};

jest.unstable_mockModule("../src/config/firebase.js", () => ({
  getDb: () => ({
    collection: mockCollection,
    batch: () => {
      const ops = [];
      return {
        delete: (ref) => ops.push(["delete", ref]),
        commit: jest.fn().mockResolvedValue(undefined),
      };
    },
    runTransaction: mockRunTransaction,
  }),
  APPOINTMENTS_COLLECTION: "appointments",
  FieldValue: {
    serverTimestamp: () => "SERVER_TS",
    delete: () => "DELETE_FIELD",
  },
}));

const mockSend = jest.fn().mockResolvedValue({ messageId: "msg-1" });
jest.unstable_mockModule("../src/services/emailService.js", () => ({
  sendAppointmentReminder: mockSend,
  sendRawEmail: jest.fn(),
}));

// Dynamic imports after mocks
const { createAppointmentSchema } = await import(
  "../src/middleware/validateRequest.js"
);
const appointmentService = await import("../src/services/appointmentService.js");
const { checkAndSendReminders } = await import(
  "../src/services/reminderService.js"
);

describe("createAppointmentSchema validation", () => {
  test("accepts valid payload", () => {
    const result = createAppointmentSchema.safeParse({
      name: "Alice",
      email: "alice@example.com",
      appointment_time: "2026-12-20T10:30",
      reminder_lead_minutes: 5,
      message: "Hello",
    });
    expect(result.success).toBe(true);
    expect(result.data.email).toBe("alice@example.com");
    expect(result.data.reminder_lead_minutes).toBe(5);
  });

  test("rejects invalid email", () => {
    const result = createAppointmentSchema.safeParse({
      name: "Bob",
      email: "not-an-email",
      appointment_time: "2026-12-20T10:30",
    });
    expect(result.success).toBe(false);
  });

  test("rejects missing name", () => {
    const result = createAppointmentSchema.safeParse({
      email: "a@b.com",
      appointment_time: "2026-12-20T10:30",
    });
    expect(result.success).toBe(false);
  });

  test("defaults invalid lead minutes to 1", () => {
    const result = createAppointmentSchema.safeParse({
      name: "C",
      email: "c@d.com",
      appointment_time: "2026-12-20T10:30",
      reminder_lead_minutes: 999,
    });
    expect(result.success).toBe(true);
    expect(result.data.reminder_lead_minutes).toBe(1);
  });
});

describe("appointmentService.createAppointment", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCollection.mockReturnValue({
      doc: () => mockDocRef,
      orderBy: () => ({ get: mockGet }),
      where: () => ({ get: mockGet }),
    });
  });

  test("creates appointment with future time", async () => {
    const future = new Date(Date.now() + 2 * 60 * 60 * 1000);
    process.env.TIMEZONE = "UTC";
    const isoLocal = future.toISOString().slice(0, 16);

    const id = await appointmentService.createAppointment({
      name: "Test User",
      email: "test@example.com",
      appointmentTime: isoLocal,
      message: "hi",
      reminderLeadMinutes: 10,
    });

    expect(id).toBe("test-appt-id-001");
    expect(mockSet).toHaveBeenCalledTimes(1);
    const payload = mockSet.mock.calls[0][0];
    expect(payload.name).toBe("Test User");
    expect(payload.email).toBe("test@example.com");
    expect(payload.reminder_lead_minutes).toBe(10);
    expect(payload.reminder_sent).toBe(false);
  });

  test("rejects past appointment time", async () => {
    await expect(
      appointmentService.createAppointment({
        name: "Past",
        email: "past@example.com",
        appointmentTime: "2020-01-01T10:00",
      })
    ).rejects.toMatchObject({ code: "PAST_TIME" });
  });
});

describe("reminderService.checkAndSendReminders", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("sends due reminder and claims atomically", async () => {
    const pastIso = new Date(Date.now() - 5 * 60 * 1000).toISOString();

    mockGet.mockResolvedValue({
      docs: [
        {
          id: "due-1",
          data: () => ({
            name: "Due User",
            email: "due@example.com",
            appointment_time: pastIso,
            appointment_time_iso: pastIso,
            reminder_lead_minutes: 1,
            reminder_sent: false,
            message: "",
          }),
          exists: true,
        },
      ],
    });

    mockCollection.mockReturnValue({
      where: () => ({ get: mockGet }),
      doc: (id) => ({
        id,
        get: jest.fn().mockResolvedValue({
          exists: true,
          data: () => ({ reminder_sent: false }),
        }),
        update: mockUpdate,
        ref: {},
      }),
    });

    mockRunTransaction.mockImplementation(async (fn) => {
      const tx = {
        get: async () => ({
          exists: true,
          data: () => ({ reminder_sent: false }),
        }),
        update: jest.fn(),
      };
      return fn(tx);
    });

    const result = await checkAndSendReminders();
    expect(result.checked).toBe(1);
    expect(result.sent).toBe(1);
    expect(result.failed).toBe(0);
    expect(mockSend).toHaveBeenCalledTimes(1);
    expect(mockSend.mock.calls[0][0].recipient).toBe("due@example.com");
  });

  test("skips when already claimed (duplicate prevention)", async () => {
    const pastIso = new Date(Date.now() - 5 * 60 * 1000).toISOString();

    mockGet.mockResolvedValue({
      docs: [
        {
          id: "already-sent",
          data: () => ({
            name: "X",
            email: "x@example.com",
            appointment_time: pastIso,
            appointment_time_iso: pastIso,
            reminder_lead_minutes: 1,
            reminder_sent: false,
          }),
        },
      ],
    });

    mockCollection.mockReturnValue({
      where: () => ({ get: mockGet }),
      doc: () => ({}),
    });

    // Transaction returns false → already claimed
    mockRunTransaction.mockResolvedValue(false);

    const result = await checkAndSendReminders();
    expect(result.sent).toBe(0);
    expect(mockSend).not.toHaveBeenCalled();
  });
});
