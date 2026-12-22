/**
 * Date/timezone helpers for appointment times.
 * Frontend sends naive local times like "2026-12-20T10:30".
 * We interpret them in the configured TIMEZONE (default Asia/Kolkata).
 */

import { logger } from "./logger.js";

const DEFAULT_TZ = "Asia/Kolkata";

export function getTimezone() {
  return process.env.TIMEZONE || DEFAULT_TZ;
}

/**
 * Parse an appointment time string into a Date in the configured timezone.
 * Accepts "YYYY-MM-DDTHH:mm" (naive) or full ISO with offset.
 * @param {string} raw
 * @returns {Date|null}
 */
export function parseAppointmentTime(raw) {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  try {
    // Naive local datetime from frontend (length typically 16: "2026-12-20T10:30")
    if (trimmed.includes("T") && trimmed.length <= 16) {
      // Append a fixed offset approximation is avoided; we treat as local wall time
      // by creating a Date and adjusting with Intl. Use a reliable approach:
      const [datePart, timePart] = trimmed.split("T");
      const [y, m, d] = datePart.split("-").map(Number);
      const [hh, mm] = (timePart || "00:00").split(":").map(Number);
      if ([y, m, d, hh, mm].some((n) => Number.isNaN(n))) return null;

      // Build an ISO string that we interpret in the target timezone via
      // a temporary UTC construction + offset lookup.
      const probe = new Date(Date.UTC(y, m - 1, d, hh, mm, 0));
      const offsetMs = getTimezoneOffsetMs(probe, getTimezone());
      // Wall time in TZ = UTC + offset → actual UTC = wall - offset
      return new Date(probe.getTime() - offsetMs);
    }

    const dt = new Date(trimmed);
    if (Number.isNaN(dt.getTime())) return null;
    return dt;
  } catch (err) {
    logger.warn("parseAppointmentTime failed", { raw, error: String(err) });
    return null;
  }
}

/**
 * Get timezone offset in milliseconds for a given date in a named zone.
 * Positive offset means the zone is ahead of UTC.
 */
function getTimezoneOffsetMs(date, timeZone) {
  try {
    const dtf = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });
    const parts = dtf.formatToParts(date);
    const map = {};
    for (const p of parts) {
      if (p.type !== "literal") map[p.type] = p.value;
    }
    // hour can be "24" in some locales at midnight – normalize
    let hour = Number(map.hour);
    if (hour === 24) hour = 0;
    const asUTC = Date.UTC(
      Number(map.year),
      Number(map.month) - 1,
      Number(map.day),
      hour,
      Number(map.minute),
      Number(map.second)
    );
    return asUTC - date.getTime();
  } catch {
    return 0;
  }
}

/**
 * Format a Date for display in the configured timezone.
 * e.g. "10:30 AM on December 20, 2026"
 */
export function formatAppointmentDisplay(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return "—";
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: getTimezone(),
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
      month: "long",
      day: "numeric",
      year: "numeric",
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

/**
 * Current time as Date (system clock – assumed accurate / NTP).
 */
export function now() {
  return new Date();
}
