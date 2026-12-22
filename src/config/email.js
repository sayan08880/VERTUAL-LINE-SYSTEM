/** Brevo HTTPS API if BREVO_API_KEY is set, otherwise SMTP. */
import nodemailer from "nodemailer";

let transporter = null;

export function getSmtpTransport() {
  if (transporter) return transporter;
  const { SMTP_HOST, SMTP_USER, SMTP_PASSWORD } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASSWORD) {
    throw new Error("Set BREVO_API_KEY, or SMTP_HOST, SMTP_USER and SMTP_PASSWORD");
  }
  let port = Number(process.env.SMTP_PORT) || 587;
  // Render free blocks 25, 465 and 587; Brevo also accepts 2525.
  if (process.env.RENDER && [25, 465, 587].includes(port)) port = 2525;
  transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port,
    secure: port === 465,
    requireTLS: port !== 465,
    auth: { user: SMTP_USER, pass: SMTP_PASSWORD },
    connectionTimeout: 20000,
    socketTimeout: 20000,
  });
  return transporter;
}

export function verifyMailTransport() {
  if (!process.env.EMAIL_FROM_ADDRESS) throw new Error("EMAIL_FROM_ADDRESS is not configured");
  if (!process.env.BREVO_API_KEY) getSmtpTransport();
  return Promise.resolve();
}

export function resetMailTransporter() {
  transporter = null;
}
