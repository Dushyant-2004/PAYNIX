import "server-only";
import nodemailer from "nodemailer";
import { ApiError } from "@/lib/api/api-error";
import { getEnvironment } from "@/lib/validation/env";

export async function sendOtpEmail(email: string, code: string) {
  const env = getEnvironment();

  if (!env.SMTP_HOST) {
    throw new ApiError(503, "Email delivery is not configured.", "SMTP_NOT_CONFIGURED");
  }

  const secure = env.SMTP_SECURE === "true";
  const parsedPort = Number(env.SMTP_PORT ?? (secure ? 465 : 587));
  const port = Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65_535
    ? parsedPort
    : secure
      ? 465
      : 587;

  const implicitTls = port === 465 || secure;
  const requireTls = !implicitTls;

  const transport = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port,
    secure: implicitTls,
    requireTLS: requireTls,
    tls: { minVersion: "TLSv1.2" },
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });

  try {
    await transport.sendMail({
      from: env.SMTP_FROM || env.SMTP_USER || "PAYNIX <no-reply@paynix.local>",
      to: email,
      subject: "Your PAYNIX sign-in code",
      text: `Your PAYNIX sign-in code is ${code}. It expires in 10 minutes. If you didn't request it, ignore this email.`,
      html: `<div style="font-family:Arial,sans-serif;background:#090d19;color:#e8eeff;padding:32px;border-radius:16px"><p style="margin:0 0 8px;font-size:13px;color:#9aa8c3">PAYNIX sign-in</p><p style="margin:0 0 16px;font-size:15px">Use this one-time code to sign in:</p><p style="margin:0 0 16px;font-size:32px;font-weight:700;letter-spacing:8px">${code}</p><p style="margin:0;font-size:12px;color:#9aa8c3">It expires in 10 minutes. If you didn't request it, ignore this email.</p></div>`,
    });
  } catch {
    throw new ApiError(502, "Couldn't send the email. Please try again.", "EMAIL_SEND_FAILED");
  }
}
