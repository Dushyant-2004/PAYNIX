import "server-only";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { getEnvironment } from "@/lib/validation/env";

export const DEFAULT_TRUSTED_DEVICE_TTL_SECONDS = 7 * 24 * 60 * 60;
const MAX_TRUSTED_DEVICE_TTL_SECONDS = 30 * 24 * 60 * 60;
const MIN_TRUSTED_DEVICE_TTL_SECONDS = 5 * 60;

export type TrustedTokenPayload = {
  email: string;
  iat: number;
  exp: number;
  jti: string;
};

function secret() {
  return getEnvironment().SESSION_SECRET;
}

export function getTrustedDeviceTtlSeconds() {
  const raw = Number(getEnvironment().TRUSTED_DEVICE_TTL_SECONDS);
  if (!Number.isFinite(raw) || raw <= 0) return DEFAULT_TRUSTED_DEVICE_TTL_SECONDS;
  return Math.min(
    MAX_TRUSTED_DEVICE_TTL_SECONDS,
    Math.max(MIN_TRUSTED_DEVICE_TTL_SECONDS, Math.floor(raw)),
  );
}

function signatureFor(encodedPayload: string) {
  return createHmac("sha256", secret())
    .update(`trusted-device:${encodedPayload}`)
    .digest("base64url");
}

export function createTrustedToken(
  email: string,
  nowMs = Date.now(),
  ttlSeconds = getTrustedDeviceTtlSeconds(),
) {
  const iat = Math.floor(nowMs / 1000);
  const payload: TrustedTokenPayload = {
    email: email.trim().toLowerCase(),
    iat,
    exp: iat + ttlSeconds,
    jti: randomBytes(24).toString("base64url"),
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return { token: `${encoded}.${signatureFor(encoded)}`, payload };
}

export function verifyTrustedToken(raw: string | undefined, nowMs = Date.now()): TrustedTokenPayload | null {
  if (!raw || raw.length > 1024) return null;
  const [encoded, signature, ...rest] = raw.split(".");
  if (!encoded || !signature || rest.length > 0) return null;
  const expected = Buffer.from(signatureFor(encoded));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Partial<TrustedTokenPayload>;
    if (
      typeof parsed.email !== "string" ||
      !parsed.email ||
      parsed.email.length > 254 ||
      typeof parsed.iat !== "number" ||
      typeof parsed.exp !== "number" ||
      typeof parsed.jti !== "string" ||
      parsed.jti.length < 16
    ) {
      return null;
    }
    const nowSeconds = Math.floor(nowMs / 1000);
    if (parsed.exp <= nowSeconds || parsed.iat > nowSeconds + 60) return null;
    if (parsed.exp - parsed.iat > MAX_TRUSTED_DEVICE_TTL_SECONDS + 60) return null;
    if (parsed.exp - parsed.iat <= 0) return null;
    return {
      email: parsed.email.trim().toLowerCase(),
      iat: parsed.iat,
      exp: parsed.exp,
      jti: parsed.jti,
    };
  } catch {
    return null;
  }
}

export function hashTrustedTokenId(jti: string) {
  return createHash("sha256").update(`${secret()}:trusted-device:${jti}`).digest("hex");
}
