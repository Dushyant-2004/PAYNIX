import "server-only";
import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { getEnvironment } from "@/lib/validation/env";

export const OTP_TTL_MS = 10 * 60 * 1000;
export const OTP_RESEND_COOLDOWN_MS = 25 * 1000;
export const OTP_MAX_ATTEMPTS = 5;

export function generateOtpCode() {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

export function hashOtpCode(email: string, code: string) {
  const { SESSION_SECRET } = getEnvironment();
  return createHash("sha256")
    .update(`${SESSION_SECRET}:otp:${email}:${code}`)
    .digest("hex");
}

export function otpMatches(email: string, code: string, codeHash: string) {
  const expected = Buffer.from(hashOtpCode(email, code), "hex");
  const actual = Buffer.from(codeHash, "hex");
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
