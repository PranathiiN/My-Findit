/**
 * Email diagnostics:  npm run email:check            – settings, SMTP connection test, recent emails
 *                     npm run email:check -- --send you@example.com   – also send a test email now
 *                     npm run email:check -- --retry                  – retry waiting and failed emails right away
 * Never prints the SMTP password.
 */
import "dotenv/config";
import nodemailer from "nodemailer";
import { env } from "../src/config/env.js";
import { prisma } from "../src/config/prisma.js";

const sendTo = (() => {
  const i = process.argv.indexOf("--send");
  return i > -1 ? process.argv[i + 1] : null;
})();

async function main() {
  console.log("\nEmail settings (backend/.env)");
  console.log(`  EMAIL_ENABLED   ${env.EMAIL_ENABLED}`);
  console.log(`  EMAIL_TRANSPORT ${env.EMAIL_TRANSPORT}`);
  console.log(`  SMTP_HOST:PORT  ${env.SMTP_HOST}:${env.SMTP_PORT}  secure=${env.SMTP_SECURE}`);
  console.log(`  SMTP_USER       ${env.SMTP_USER || "(none)"}`);
  console.log(`  SMTP_PASSWORD   ${env.SMTP_PASSWORD ? `set (${env.SMTP_PASSWORD.length} characters${/\s/.test(env.SMTP_PASSWORD) ? ", CONTAINS SPACES – remove them" : ""})` : "(empty)"}`);
  console.log(`  EMAIL_FROM      ${env.EMAIL_FROM}`);

  if (env.EMAIL_TRANSPORT === "smtp") {
    console.log("\nSMTP connection test");
    const t = nodemailer.createTransport({ host: env.SMTP_HOST, port: env.SMTP_PORT, secure: env.SMTP_SECURE, auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined, connectionTimeout: 10_000 });
    try {
      await t.verify();
      console.log("  ✔ Connected and signed in");
      if (sendTo) {
        const info = await t.sendMail({ from: env.EMAIL_FROM, to: sendTo, subject: "FindIt test email", text: "If you can read this, FindIt can send email from this computer." });
        console.log(`  ✔ Test email sent to ${sendTo} (${info.response})`);
      }
    } catch (e) {
      const msg = (e as Error).message;
      console.log(`  ✖ ${msg}`);
      if (/Invalid login|Username and Password not accepted|535/i.test(msg)) console.log("    → The app password is wrong. Create a new one and paste it after SMTP_PASSWORD= with no spaces, then restart the app.");
      else if (/ECONNREFUSED/.test(msg)) console.log("    → Nothing is listening at that host/port (for Mailpit: is mailpit.exe running?).");
      else if (/ETIMEDOUT|ENOTFOUND|EAI_AGAIN/.test(msg)) console.log("    → Can't reach the mail server – check the internet connection, or a firewall/antivirus blocking port 587.");
    }
  }

  if (process.argv.includes("--retry")) {
    // Due now; FAILED ones get a fresh set of attempts. The running app's email worker sends them within seconds.
    const r = await prisma.emailOutbox.updateMany({ where: { status: { in: ["PENDING", "FAILED"] } }, data: { status: "PENDING", runAfter: new Date(), attempts: 0 } });
    console.log(`\nRetry: ${r.count} waiting/failed email(s) will be sent by the running app within a few seconds.`);
  }

  console.log("\nLatest emails in the queue");
  const rows = await prisma.emailOutbox.findMany({ orderBy: { createdAt: "desc" }, take: 10 });
  if (!rows.length) console.log("  (none yet)");
  for (const r of rows) {
    const when = r.createdAt.toISOString().replace("T", " ").slice(0, 16);
    console.log(`  ${when} UTC  ${r.status.padEnd(7)} attempts=${r.attempts}  to=${r.toEmail}`);
    console.log(`      ${r.subject}`);
    if (r.lastError) console.log(`      last error: ${r.lastError}`);
    if (r.status === "PENDING" && r.attempts > 0) console.log(`      next try: ${r.runAfter.toISOString().replace("T", " ").slice(0, 16)} UTC`);
  }
  console.log("");
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
