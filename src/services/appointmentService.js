/**
 * Appointment CRUD against Firestore collection "appointments".
 * Field names preserved for compatibility with existing data.
 */

import {
  getDb,
  APPOINTMENTS_COLLECTION,
  FieldValue,
} from "../config/firebase.js";
import { logger } from "../utils/logger.js";
import { parseAppointmentTime } from "../utils/dateUtils.js";

const ALLOWED_LEAD_MINUTES = new Set([1, 2, 5, 10, 15, 30, 60]);

/**
 * Create a new appointment document.
 * @returns {Promise<string>} document id
 */
export async function createAppointment({
  name,
  email,
  appointmentTime,
  message = "",
  reminderLeadMinutes = 1,
}) {
  const lead = Number(reminderLeadMinutes);
  const leadMinutes = ALLOWED_LEAD_MINUTES.has(lead) ? lead : 1;

  const parsed = parseAppointmentTime(appointmentTime);
  if (!parsed) {
    throw Object.assign(new Error("Invalid appointment date/time"), {
      status: 400,
      code: "INVALID_TIME",
    });
  }

  // Reject times that are already in the past (with a small grace window)
  const graceMs = 60 * 1000;
  if (parsed.getTime() < Date.now() - graceMs) {
    throw Object.assign(
      new Error("Appointment time must be in the future"),
      { status: 400, code: "PAST_TIME" }
    );
  }

  const db = getDb();
  const docRef = db.collection(APPOINTMENTS_COLLECTION).doc();

  // Store the original string the client sent for display/compatibility,
  // plus a normalized ISO for reliable comparisons.
  await docRef.set({
    name: name.trim(),
    email: email.trim().toLowerCase(),
    appointment_time: appointmentTime.trim(),
    appointment_time_iso: parsed.toISOString(),
    message: String(message || "").trim().slice(0, 1000),
    reminder_lead_minutes: leadMinutes,
    reminder_sent: false,
    created_at: FieldValue.serverTimestamp(),
  });

  logger.info("Appointment created", { id: docRef.id, email: email.trim() });
  return docRef.id;
}

/**
 * List all appointments ordered by appointment_time.
 */
export async function listAppointments() {
  const db = getDb();
  const snapshot = await db
    .collection(APPOINTMENTS_COLLECTION)
    .orderBy("appointment_time")
    .get();

  return snapshot.docs.map((doc) => serializeDoc(doc));
}

/**
 * Get a single appointment by id.
 */
export async function getAppointmentById(id) {
  const db = getDb();
  const doc = await db.collection(APPOINTMENTS_COLLECTION).doc(id).get();
  if (!doc.exists) return null;
  return serializeDoc(doc);
}

/**
 * Pending reminders (reminder_sent === false).
 */
export async function getPendingAppointments() {
  const db = getDb();
  const snapshot = await db
    .collection(APPOINTMENTS_COLLECTION)
    .where("reminder_sent", "==", false)
    .get();

  return snapshot.docs.map((doc) => serializeDoc(doc));
}

/**
 * Atomically claim a reminder: only succeed if reminder_sent is still false.
 * Returns true if this caller won the claim (and marked sent).
 * Call AFTER the email provider confirms success, or use a two-phase approach.
 *
 * For correctness we do:
 *  1. Transaction: if !reminder_sent → set reminder_sent = true (reserve)
 *  2. Send email
 *  3. If send fails → set reminder_sent back to false
 *
 * This function performs step 1 (reserve). Use releaseReminderClaim on failure.
 */
export async function claimReminder(docId) {
  const db = getDb();
  const ref = db.collection(APPOINTMENTS_COLLECTION).doc(docId);

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return false;
    const data = snap.data();
    if (data.reminder_sent === true) return false;
    tx.update(ref, {
      reminder_sent: true,
      reminder_claimed_at: FieldValue.serverTimestamp(),
    });
    return true;
  });
}

export async function releaseReminderClaim(docId) {
  const db = getDb();
  await db.collection(APPOINTMENTS_COLLECTION).doc(docId).update({
    reminder_sent: false,
    reminder_claimed_at: FieldValue.delete(),
  });
}

/**
 * Mark reminder as sent (legacy simple path – prefer claimReminder).
 */
export async function markReminderSent(docId) {
  const db = getDb();
  await db.collection(APPOINTMENTS_COLLECTION).doc(docId).update({
    reminder_sent: true,
  });
}

export async function deleteAppointment(id) {
  const db = getDb();
  await db.collection(APPOINTMENTS_COLLECTION).doc(id).delete();
  logger.info("Appointment deleted", { id });
}

export async function deleteAllAppointments() {
  const db = getDb();
  const snapshot = await db.collection(APPOINTMENTS_COLLECTION).get();
  let count = 0;
  let batch = db.batch();

  for (const doc of snapshot.docs) {
    batch.delete(doc.ref);
    count += 1;
    if (count % 400 === 0) {
      await batch.commit();
      batch = db.batch();
    }
  }
  if (count % 400 !== 0) {
    await batch.commit();
  }
  logger.info("All appointments cleared", { count });
  return count;
}

function serializeDoc(doc) {
  const data = doc.data() || {};
  const out = { id: doc.id, ...data };

  if (out.created_at && typeof out.created_at.toDate === "function") {
    out.created_at = out.created_at.toDate().toISOString();
  } else if (out.created_at && out.created_at._seconds) {
    out.created_at = new Date(out.created_at._seconds * 1000).toISOString();
  }

  if (out.reminder_claimed_at && typeof out.reminder_claimed_at.toDate === "function") {
    out.reminder_claimed_at = out.reminder_claimed_at.toDate().toISOString();
  }

  return out;
}
