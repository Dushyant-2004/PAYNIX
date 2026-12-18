import "server-only";
import {
  createHash,
  createHmac,
  createPublicKey,
  randomBytes,
  timingSafeEqual,
  verify as verifySignature,
  type JsonWebKey as NodeJsonWebKey,
} from "node:crypto";
import { getEnvironment } from "@/lib/validation/env";

export const GOOGLE_FLOW_TTL_MS = 10 * 60 * 1000;
const GOOGLE_ISSUERS = new Set(["accounts.google.com", "https://accounts.google.com"]);
const GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const JWKS_CACHE_MS = 5 * 60 * 1000;
const CLOCK_SKEW_SECONDS = 60;
const MAX_ID_TOKEN_AGE_SECONDS = 10 * 60;

type GoogleJwk = {
  kty?: string;
  kid?: string;
  n?: string;
  e?: string;
  alg?: string;
  use?: string;
};

type JwksResponse = { keys?: GoogleJwk[] };

export type GoogleOAuthFlow = {
  state: string;
  nonce: string;
  codeVerifier: string;
  codeChallenge: string;
  expiresAt: number;
};

export type GoogleClaims = {
  sub: string;
  email: string;
  name?: string;
};

let jwksCache: { keys: Map<string, GoogleJwk>; fetchedAt: number } | null = null;

export class GoogleIdTokenError extends Error {
  constructor(
    public readonly reason: string,
    message: string,
  ) {
    super(message);
    this.name = "GoogleIdTokenError";
  }
}

export function safeEqualString(left: string, right: string) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return (
    leftBuffer.length === rightBuffer.length &&
    timingSafeEqual(leftBuffer, rightBuffer)
  );
}

export function hashGoogleOAuthFlowValue(value: string) {
  return createHash("sha256")
    .update(`${getEnvironment().SESSION_SECRET}:google-oauth:${value}`)
    .digest("hex");
}

export function createGoogleOAuthFlow(now = Date.now()): GoogleOAuthFlow {
  const state = randomBytes(24).toString("base64url");
  const nonce = randomBytes(24).toString("base64url");
  const codeVerifier = randomBytes(32).toString("base64url");
  const codeChallenge = createHash("sha256").update(codeVerifier).digest("base64url");
  return { state, nonce, codeVerifier, codeChallenge, expiresAt: now + GOOGLE_FLOW_TTL_MS };
}

function flowSignature(encodedPayload: string) {
  return createHmac("sha256", getEnvironment().SESSION_SECRET)
    .update(`google-oauth-flow:${encodedPayload}`)
    .digest("base64url");
}

export function serializeGoogleOAuthFlow(flow: GoogleOAuthFlow) {
  const encoded = Buffer.from(JSON.stringify(flow)).toString("base64url");
  return `${encoded}.${flowSignature(encoded)}`;
}

export function parseGoogleOAuthFlow(raw: string | undefined, now = Date.now()): GoogleOAuthFlow | null {
  if (!raw || raw.length > 1024) return null;
  const [encoded, signature, ...rest] = raw.split(".");
  if (!encoded || !signature || rest.length > 0) return null;
  const expected = Buffer.from(flowSignature(encoded));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Partial<GoogleOAuthFlow>;
    if (
      typeof parsed.state !== "string" ||
      typeof parsed.nonce !== "string" ||
      typeof parsed.codeVerifier !== "string" ||
      typeof parsed.codeChallenge !== "string" ||
      typeof parsed.expiresAt !== "number" ||
      parsed.state.length < 16 ||
      parsed.nonce.length < 16 ||
      parsed.codeVerifier.length < 32 ||
      parsed.codeChallenge !==
        createHash("sha256").update(parsed.codeVerifier).digest("base64url") ||
      parsed.expiresAt <= now ||
      parsed.expiresAt > now + GOOGLE_FLOW_TTL_MS + 60_000
    ) {
      return null;
    }
    return {
      state: parsed.state,
      nonce: parsed.nonce,
      codeVerifier: parsed.codeVerifier,
      codeChallenge: parsed.codeChallenge,
      expiresAt: parsed.expiresAt,
    };
  } catch {
    return null;
  }
}

async function fetchGoogleJwks(force = false) {
  if (!force && jwksCache && Date.now() - jwksCache.fetchedAt < JWKS_CACHE_MS) {
    return jwksCache.keys;
  }
  const response = await fetch(GOOGLE_JWKS_URL, {
    cache: "no-store",
    signal: AbortSignal.timeout(5_000),
  });
  if (!response.ok) throw new GoogleIdTokenError("jwks_unavailable", "Google keys unavailable.");
  const body = (await response.json()) as JwksResponse;
  const keys = new Map<string, GoogleJwk>();
  for (const key of body.keys ?? []) {
    if (key.kty === "RSA" && key.kid && key.n && key.e) keys.set(key.kid, key);
  }
  if (keys.size === 0) throw new GoogleIdTokenError("jwks_unavailable", "Google keys unavailable.");
  jwksCache = { keys, fetchedAt: Date.now() };
  return keys;
}

function decodeJwtPart<T>(part: string): T {
  return JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as T;
}

export async function verifyGoogleIdToken(input: {
  idToken: string;
  clientId: string;
  expectedNonce: string;
  getJwks?: (force?: boolean) => Promise<Map<string, GoogleJwk>>;
  now?: number;
}): Promise<GoogleClaims> {
  const parts = input.idToken.split(".");
  if (parts.length !== 3) throw new GoogleIdTokenError("malformed", "Malformed Google identity token.");
  const [encodedHeader, encodedPayload, encodedSignature] = parts;

  let header: { alg?: string; kid?: string };
  let payload: Record<string, unknown>;
  try {
    header = decodeJwtPart(encodedHeader);
    payload = decodeJwtPart(encodedPayload);
  } catch {
    throw new GoogleIdTokenError("malformed", "Malformed Google identity token.");
  }
  if (header.alg !== "RS256" || !header.kid) {
    throw new GoogleIdTokenError("algorithm", "Unsupported Google identity token.");
  }

  const getJwks = input.getJwks ?? fetchGoogleJwks;
  let jwk = (await getJwks()).get(header.kid);
  if (!jwk) jwk = (await getJwks(true)).get(header.kid);
  if (!jwk) throw new GoogleIdTokenError("unknown_key", "Unknown Google signing key.");
  if ((jwk.use !== undefined && jwk.use !== "sig") || (jwk.alg !== undefined && jwk.alg !== "RS256")) {
    throw new GoogleIdTokenError("key_metadata", "Invalid Google signing key metadata.");
  }

  let signatureValid = false;
  try {
    const publicKey = createPublicKey({
      key: jwk as unknown as NodeJsonWebKey,
      format: "jwk",
    });
    signatureValid = verifySignature(
      "RSA-SHA256",
      Buffer.from(`${encodedHeader}.${encodedPayload}`),
      publicKey,
      Buffer.from(encodedSignature, "base64url"),
    );
  } catch {
    signatureValid = false;
  }
  if (!signatureValid) throw new GoogleIdTokenError("signature", "Invalid Google identity token signature.");

  const nowSeconds = Math.floor((input.now ?? Date.now()) / 1000);
  const issuer = typeof payload.iss === "string" ? payload.iss : "";
  if (!GOOGLE_ISSUERS.has(issuer)) throw new GoogleIdTokenError("issuer", "Invalid Google token issuer.");
  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (
    audiences.length === 0 ||
    !audiences.every((audience): audience is string => typeof audience === "string") ||
    !audiences.includes(input.clientId)
  ) {
    throw new GoogleIdTokenError("audience", "Invalid Google token audience.");
  }
  if (
    (audiences.length > 1 && payload.azp !== input.clientId) ||
    (payload.azp !== undefined &&
      (typeof payload.azp !== "string" || payload.azp !== input.clientId))
  ) {
    throw new GoogleIdTokenError("authorized_party", "Invalid Google token authorized party.");
  }
  if (typeof payload.exp !== "number" || payload.exp <= nowSeconds) {
    throw new GoogleIdTokenError("expired", "Google sign-in expired. Please try again.");
  }
  if (typeof payload.iat !== "number" || payload.iat > nowSeconds + CLOCK_SKEW_SECONDS) {
    throw new GoogleIdTokenError("issued_at", "Invalid Google token issue time.");
  }
  if (nowSeconds - payload.iat > MAX_ID_TOKEN_AGE_SECONDS + CLOCK_SKEW_SECONDS) {
    throw new GoogleIdTokenError("too_old", "Google sign-in token is too old.");
  }
  if (typeof payload.nonce !== "string" || !safeEqualString(payload.nonce, input.expectedNonce)) {
    throw new GoogleIdTokenError("nonce", "Google sign-in verification failed. Please try again.");
  }
  if (payload.email_verified !== true) {
    throw new GoogleIdTokenError("email_unverified", "Your Google email isn't verified.");
  }
  if (typeof payload.sub !== "string" || !payload.sub || payload.sub.length > 255) {
    throw new GoogleIdTokenError("subject", "Google account identifier is missing.");
  }
  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+$/.test(email)) {
    throw new GoogleIdTokenError("email", "Google account email is missing.");
  }
  const name = typeof payload.name === "string" ? payload.name.trim().slice(0, 80) : undefined;
  return { sub: payload.sub, email, name: name || undefined };
}

export function getGoogleOidcConfig(origin?: string) {
  const env = getEnvironment();
  return {
    clientId: env.GOOGLE_CLIENT_ID ?? "",
    clientSecret: env.GOOGLE_CLIENT_SECRET ?? "",
    redirectUri:
      env.GOOGLE_REDIRECT_URI ||
      `${origin || env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/auth/google/callback`,
  };
}
