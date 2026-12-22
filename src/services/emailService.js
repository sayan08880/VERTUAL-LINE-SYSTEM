/**
 * Email sending via Nodemailer.
 * Always sends FROM the configured professional address TO the customer's email.
 */

import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

import { getSmtpTransport } from "../config/email.js";
import { logger } from "../utils/logger.js";
import { formatAppointmentDisplay } from "../utils/dateUtils.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const TEMPLATE_PATH = join(__dirname, "../templates/reminderEmail.html");

let templateCache = null;

function loadTemplate() {
  if (templateCache) return templateCache;
  try {
    templateCache = readFileSync(TEMPLATE_PATH, "utf8");
  } catch {
    templateCache = null;
  }
  return templateCache;
}

/**
 * Very small mustache-like replacement for {{name}}, {{date}}, {{time}}, {{customMessage}}
 * and simple {{#if customMessage}}...{{/if}} block.
 */
function renderTemplate(html, vars) {
  let out = html;
  // Conditional block
  out = out.replace(
    /\{\{#if customMessage\}\}([\s\S]*?)\{\{\/if\}\}/g,
    vars.customMessage ? "$1" : ""
  );
  for (const [key, value] of Object.entries(vars)) {
    const re = new RegExp(`\\{\\{${key}\\}\\}`, "g");
    out = out.replace(re, value ?? "");
  }
  return out;
}

/**
 * Build plain-text fallback body.
 */
function buildPlainText({ name, displayDate, displayTime, customMessage }) {
  let body =
    `Hello ${name},\n\n` +
    `This is a reminder that your appointment is scheduled for:\n` +
    `Date: ${displayDate}\n` +
    `Time: ${displayTime}\n\n`;
  if (customMessage) {
    body += `${customMessage}\n\n`;
  }
  body +=
    `Please arrive on time.\n\n` +
    `Thank you for using Virtual Line System.\n`;
  return body;
}

/**
 * Send an appointment reminder email to the customer.
 * @param {object} opts
 * @param {string} opts.name
 * @param {string} opts.recipient  – customer's email
 * @param {Date|string} opts.appointmentTime
 * @param {string} [opts.customMessage]
 * @returns {Promise<{ messageId: string }>}
 */
export async function sendAppointmentReminder({
  name,
  recipient,
  appointmentTime,
  customMessage = "",
}) {
  if (!recipient || !recipient.includes("@")) {
    throw new Error("Invalid recipient email");
  }

  const dateObj =
    appointmentTime instanceof Date
      ? appointmentTime
      : new Date(appointmentTime);

  const fullDisplay = formatAppointmentDisplay(dateObj);
  // Split roughly into date / time for the template
  // format is like "10:30 AM on December 20, 2026"
  let displayTime = fullDisplay;
  let displayDate = fullDisplay;
  const onIdx = fullDisplay.indexOf(" on ");
  if (onIdx !== -1) {
    displayTime = fullDisplay.slice(0, onIdx);
    displayDate = fullDisplay.slice(onIdx + 4);
  }

  const safeMessage = (customMessage || "")
    .replace(/\{name\}/gi, name)
    .replace(/\{time\}/gi, fullDisplay)
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  const subject = "APPOINTMENT REMINDER – VIRTUAL LINE SYSTEM";

  const htmlTemplate = loadTemplate();
  const html = htmlTemplate
    ? renderTemplate(htmlTemplate, {
        name: escapeHtml(name),
        date: escapeHtml(displayDate),
        time: escapeHtml(displayTime),
        customMessage: safeMessage,
      })
    : null;

  const text = buildPlainText({
    name,
    displayDate,
    displayTime,
    customMessage: (customMessage || "")
      .replace(/\{name\}/gi, name)
      .replace(/\{time\}/gi, fullDisplay),
  });

  const apiKey = process.env.BREVO_API_KEY;
  const fromAddress = (process.env.EMAIL_FROM_ADDRESS || "").trim();
  const fromName = (process.env.EMAIL_FROM_NAME || "Virtual Line System").trim();
  if (!fromAddress || !fromAddress.includes("@")) throw new Error("EMAIL_FROM_ADDRESS must be a verified Brevo sender");

  if (!apiKey) {
    const info = await getSmtpTransport().sendMail({
      from: { name: fromName, address: fromAddress },
      to: { name, address: recipient },
      subject,
      text,
      html: html || undefined,
    });
    logger.info("SMTP accepted reminder", { messageId: info.messageId });
    return { messageId: info.messageId };
  }

  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": apiKey, accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({ sender: { name: fromName, email: fromAddress }, to: [{ email: recipient, name }], subject, textContent: text, ...(html ? { htmlContent: html } : {}) }),
    signal: AbortSignal.timeout(20000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = result.message || result.code || `HTTP ${response.status}`;
    logger.error("Brevo API email delivery failed", { to: recipient, status: response.status, detail });
    throw new Error(`Brevo API rejected email: ${detail}`);
  }
  logger.info("Brevo API accepted reminder", { to: recipient, messageId: result.messageId });
  return { messageId: result.messageId || "accepted" };
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Low-level send for tests / other use.
 */
export async function sendRawEmail({ to, subject, text, html }) {
  const apiKey = process.env.BREVO_API_KEY;
  const fromAddress = (process.env.EMAIL_FROM_ADDRESS || "").trim();
  if (!apiKey || !fromAddress) throw new Error("BREVO_API_KEY and EMAIL_FROM_ADDRESS are required");
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": apiKey, "content-type": "application/json" },
    body: JSON.stringify({ sender: { name: process.env.EMAIL_FROM_NAME || "Virtual Line System", email: fromAddress }, to: [{ email: to }], subject, textContent: text, ...(html ? { htmlContent: html } : {}) }),
    signal: AbortSignal.timeout(20000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Brevo API rejected email: ${result.message || response.status}`);
  return result;
}
