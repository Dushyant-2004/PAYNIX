import "server-only";
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";

const COOKIE_NAME =
  process.env.NODE_ENV === "production"
    ? "__Host-paynix_rate_limit_client"
    : "paynix_rate_limit_client";
const CLIENT_ID_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const CLIENT_ID_TTL_SECONDS = 24 * 60 * 60;

export async function getRateLimitClientId() {
  const cookieStore = await cookies();
  const existing = cookieStore.get(COOKIE_NAME)?.value;
  if (existing && CLIENT_ID_PATTERN.test(existing)) return existing;

  const clientId = randomBytes(32).toString("base64url");
  cookieStore.set(COOKIE_NAME, clientId, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: CLIENT_ID_TTL_SECONDS,
  });
  return clientId;
}
