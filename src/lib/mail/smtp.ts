import "server-only";
import nodemailer from "nodemailer";
import { ApiError } from "@/lib/api/api-error";
import { getEnvironment } from "@/lib/validation/env";

export async function sendOtpEmail(email: string, code: string) {
  const env = getEnvironment();

  // ponytail: dev fallback logs the code when SMTP is unset; remove once SMTP is configured everywhere.
  if (!env.SMTP_HOST) {
    if (process.env.NODE_ENV !== "production") {
      console.info(`[dev] Sign-in code for ${email}: ${code}`);
      return;
    }
    throw new ApiError(503, "Email delivery is not configured.", "SMTP_NOT_CONFIGURED");
  }

  const port = Number(env.SMTP_PORT ?? 587);
  const transport = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: Number.isFinite(port) ? port : 587,
    secure: env.SMTP_SECURE === "true",
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  });

  await transport.sendMail({
    from: env.SMTP_FROM || env.SMTP_USER || "PAYNIX <no-reply@paynix.local>",
    to: email,
    subject: `Your PAYNIX sign-in code: ${code}`,
    text: `Your PAYNIX sign-in code is ${code}. It expires in 10 minutes. If you didn't request it, ignore this email.`,
    html: `<div style="font-family:Arial,sans-serif;background:#090d19;color:#e8eeff;padding:32px;border-radius:16px"><p style="margin:0 0 8px;font-size:13px;color:#9aa8c3">PAYNIX sign-in</p><p style="margin:0 0 16px;font-size:15px">Use this one-time code to sign in:</p><p style="margin:0 0 16px;font-size:32px;font-weight:700;letter-spacing:8px">${code}</p><p style="margin:0;font-size:12px;color:#9aa8c3">It expires in 10 minutes. If you didn't request it, ignore this email.</p></div>`,
  });
}
