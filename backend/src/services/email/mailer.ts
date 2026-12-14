import nodemailer, { type Transporter } from "nodemailer";
import { env } from "../../config/env.js";
import { logger } from "../../utils/logger.js";

export type OutgoingEmail = { to: string; subject: string; text: string; html: string };

/** Emails "sent" with EMAIL_TRANSPORT=memory (tests only). */
export const memoryOutbox: OutgoingEmail[] = [];
/** Tests only: make the next N sends fail, to exercise retries. */
export const memoryFailures = { remaining: 0 };

let smtp: Transporter | null = null;
function smtpTransport() {
  smtp ??= nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  return smtp;
}

/**
 * Addresses on reserved test domains (RFC 2606 / 6761: .local, .test, .example, .invalid, .localhost) can never
 * be delivered. Demo and test accounts use them (e.g. sara.thomas@findit.local), so a real mail server would
 * only bounce them back to EMAIL_FROM. They are skipped – logged, not sent – except to the memory transport.
 */
export const isUndeliverableTestAddress = (to: string) => /(^|\.)(local|test|example|invalid|localhost)$/i.test(to.trim().split("@").pop() ?? "");

/** Deliver one email through the configured transport. Throws on failure (the queue retries). */
export async function deliver(email: OutgoingEmail) {
  if (env.EMAIL_TRANSPORT === "smtp" && isUndeliverableTestAddress(email.to)) {
    logger.info("Email skipped – test address can't receive mail", { to: email.to, subject: email.subject });
    return;
  }
  switch (env.EMAIL_TRANSPORT) {
    case "memory":
      if (memoryFailures.remaining > 0) {
        memoryFailures.remaining--;
        throw new Error("Simulated SMTP failure");
      }
      memoryOutbox.push(email);
      return;
    case "log":
      // Never log the body: it can contain item details. Recipient + subject are enough to see it working.
      logger.info("Email (log transport – not sent)", { to: email.to, subject: email.subject });
      return;
    default:
      await smtpTransport().sendMail({ from: env.EMAIL_FROM, to: email.to, subject: email.subject, text: email.text, html: email.html });
  }
}
