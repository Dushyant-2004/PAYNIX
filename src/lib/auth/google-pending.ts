import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { getEnvironment } from "@/lib/validation/env";

export const GOOGLE_PENDING_TTL_MS = 10 * 60 * 1000;

export type PendingGoogleIdentity = {
  sub: string;
  email: string;
  name?: string;
  exp: number;
};

function pendingCookieName() {
  return process.env.NODE_ENV === "production"
    ? "__Host-paynix_google_pending"
    : "paynix_google_pending";
}

function signature(encodedPayload: string) {
  return createHmac("sha256", getEnvironment().SESSION_SECRET)
    .update(`google-pending:${encodedPayload}`)
    .digest("base64url");
}

export function serializePendingGoogle(identity: {
  sub: string;
  email: string;
  name?: string;
}, now = Date.now()) {
  const payload: PendingGoogleIdentity = {
    sub: identity.sub.trim(),
    email: identity.email.trim().toLowerCase(),
    ...(identity.name?.trim() ? { name: identity.name.trim().slice(0, 80) } : {}),
    exp: now + GOOGLE_PENDING_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${encoded}.${signature(encoded)}`;
}

export function parsePendingGoogle(raw: string | undefined, now = Date.now()): PendingGoogleIdentity | null {
  if (!raw || raw.length > 2048) return null;
  const [encoded, providedSignature, ...rest] = raw.split(".");
  if (!encoded || !providedSignature || rest.length > 0) return null;
  const expected = Buffer.from(signature(encoded));
  const actual = Buffer.from(providedSignature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Partial<PendingGoogleIdentity>;
    if (
      typeof parsed.sub !== "string" ||
      !parsed.sub ||
      parsed.sub.length > 255 ||
      typeof parsed.email !== "string" ||
      parsed.email.length > 254 ||
      !/^[^\s@]+@[^\s@]+$/.test(parsed.email) ||
      (parsed.name !== undefined && (typeof parsed.name !== "string" || parsed.name.length > 80)) ||
      typeof parsed.exp !== "number" ||
      parsed.exp <= now ||
      parsed.exp > now + GOOGLE_PENDING_TTL_MS + 60_000
    ) {
      return null;
    }
    return {
      sub: parsed.sub,
      email: parsed.email.toLowerCase(),
      ...(parsed.name ? { name: parsed.name } : {}),
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export async function setPendingGoogleIdentity(identity: {
  sub: string;
  email: string;
  name?: string;
}) {
  const cookieStore = await cookies();
  cookieStore.set(pendingCookieName(), serializePendingGoogle(identity), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: GOOGLE_PENDING_TTL_MS / 1000,
  });
}

export async function getPendingGoogleIdentity() {
  const cookieStore = await cookies();
  return parsePendingGoogle(cookieStore.get(pendingCookieName())?.value);
}

export async function clearPendingGoogleIdentity() {
  const cookieStore = await cookies();
  cookieStore.set(pendingCookieName(), "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}
