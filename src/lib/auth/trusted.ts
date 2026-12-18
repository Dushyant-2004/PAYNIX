import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { getEnvironment } from "@/lib/validation/env";

const COOKIE_NAME = "paynix_trusted_email";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

function sign(email: string) {
  return createHmac("sha256", getEnvironment().SESSION_SECRET).update(email).digest("hex");
}

// ponytail: device-bound trust cookie, so a known browser skips the OTP. Anyone with this browser
// can sign in as that email; require OTP again on new devices and clear the cookie on sign out.
export async function setTrustedEmail(email: string) {
  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, `${Buffer.from(email).toString("base64url")}.${sign(email)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
}

export async function getTrustedEmail() {
  const raw = (await cookies()).get(COOKIE_NAME)?.value;
  if (!raw) return null;
  const [encoded, signature] = raw.split(".");
  if (!encoded || !signature) return null;

  try {
    const email = Buffer.from(encoded, "base64url").toString("utf8");
    const expected = Buffer.from(sign(email), "hex");
    const actual = Buffer.from(signature, "hex");
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
    return email;
  } catch {
    return null;
  }
}

export async function clearTrustedEmail() {
  (await cookies()).set(COOKIE_NAME, "", { path: "/", maxAge: 0 });
}
