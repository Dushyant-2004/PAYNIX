import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import {
  GoogleIdTokenError,
  createGoogleOAuthFlow,
  parseGoogleOAuthFlow,
  safeEqualString,
  serializeGoogleOAuthFlow,
  verifyGoogleIdToken,
} from "@/lib/auth/google-oidc";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const { privateKey: otherPrivateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const publicJwk = publicKey.export({ format: "jwk" });
const jwks = new Map([["google-key-1", { ...publicJwk, kid: "google-key-1", alg: "RS256", use: "sig" }]]);

function encode(value) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function signJwt(claims, options = {}) {
  const kid = options.kid ?? "google-key-1";
  const header = { alg: "RS256", typ: "JWT", kid, ...(options.header ?? {}) };
  const signingInput = `${encode(header)}.${encode(claims)}`;
  const signature = sign(
    "RSA-SHA256",
    Buffer.from(signingInput),
    options.privateKey ?? privateKey,
  ).toString("base64url");
  return `${signingInput}.${signature}`;
}

const nowMs = Date.now();
const nowSeconds = Math.floor(nowMs / 1000);
const clientId = "test-client-id";
const nonce = "expected-nonce-1234567890";

function baseClaims(overrides = {}) {
  return {
    iss: "https://accounts.google.com",
    aud: clientId,
    sub: "google-subject-123",
    email: "User@Example.com",
    email_verified: true,
    name: "Test User",
    nonce,
    iat: nowSeconds,
    exp: nowSeconds + 600,
    ...overrides,
  };
}

function verify(claims, options = {}) {
  return verifyGoogleIdToken({
    idToken: signJwt(claims, options),
    clientId,
    expectedNonce: nonce,
    getJwks: options.getJwks ?? (async () => jwks),
    now: nowMs,
  });
}

test("accepts a valid signed ID token and normalizes identity claims", async () => {
  const result = await verify(baseClaims());
  assert.deepEqual(result, {
    sub: "google-subject-123",
    email: "user@example.com",
    name: "Test User",
  });
});

test("requires strict email_verified === true", async () => {
  for (const email_verified of [false, undefined, "true", 1]) {
    await assert.rejects(
      verify(baseClaims({ email_verified })),
      (error) => error instanceof GoogleIdTokenError && error.reason === "email_unverified",
    );
  }
});

test("rejects wrong nonce, audience, issuer, expiry, and signature", async () => {
  const cases = [
    [{ nonce: "different-nonce" }, "nonce"],
    [{ aud: "another-client" }, "audience"],
    [{ iss: "https://evil.example.com" }, "issuer"],
    [{ exp: nowSeconds - 1 }, "expired"],
    [{ iat: nowSeconds + 300 }, "issued_at"],
  ];
  for (const [overrides, reason] of cases) {
    await assert.rejects(
      verify(baseClaims(overrides)),
      (error) => error instanceof GoogleIdTokenError && error.reason === reason,
    );
  }

  await assert.rejects(
    verify(baseClaims(), { privateKey: otherPrivateKey }),
    (error) => error instanceof GoogleIdTokenError && error.reason === "signature",
  );
  await assert.rejects(
    verify(baseClaims(), { header: { alg: "none" } }),
    (error) => error instanceof GoogleIdTokenError && error.reason === "algorithm",
  );
});

test("rejects unknown signing keys and unauthorized authorized-party values", async () => {
  await assert.rejects(
    verifyGoogleIdToken({
      idToken: signJwt(baseClaims(), { kid: "missing-key" }),
      clientId,
      expectedNonce: nonce,
      getJwks: async () => jwks,
      now: nowMs,
    }),
    (error) => error instanceof GoogleIdTokenError && error.reason === "unknown_key",
  );

  await assert.rejects(
    verify(baseClaims({ azp: "another-client" })),
    (error) => error instanceof GoogleIdTokenError && error.reason === "authorized_party",
  );

  await assert.rejects(
    verify(baseClaims({ aud: [clientId, "another-client"] })),
    (error) => error instanceof GoogleIdTokenError && error.reason === "authorized_party",
  );
  await assert.rejects(
    verify(baseClaims({ aud: [clientId, "another-client"], azp: "another-client" })),
    (error) => error instanceof GoogleIdTokenError && error.reason === "authorized_party",
  );
  assert.deepEqual(
    await verify(baseClaims({ aud: [clientId, "another-client"], azp: clientId })),
    {
      sub: "google-subject-123",
      email: "user@example.com",
      name: "Test User",
    },
  );
});

test("validates optional JWK use and algorithm metadata", async () => {
  for (const key of [
    { ...publicJwk, kid: "google-key-1", use: "enc", alg: "RS256" },
    { ...publicJwk, kid: "google-key-1", use: "sig", alg: "RS384" },
  ]) {
    await assert.rejects(
      verify(baseClaims(), { getJwks: async () => new Map([["google-key-1", key]]) }),
      (error) => error instanceof GoogleIdTokenError && error.reason === "key_metadata",
    );
  }
});

test("rejects ID tokens older than the allowed age", async () => {
  await assert.rejects(
    verify(baseClaims({ iat: nowSeconds - 12 * 60 })),
    (error) => error instanceof GoogleIdTokenError && error.reason === "too_old",
  );
});

test("OAuth flow state, nonce, PKCE verifier, and expiry are generated and validated", () => {
  const flow = createGoogleOAuthFlow(1_000);
  assert.ok(flow.state.length >= 24);
  assert.ok(flow.nonce.length >= 24);
  assert.ok(flow.codeVerifier.length >= 32);
  assert.equal(
    flow.codeChallenge,
    createHash("sha256").update(flow.codeVerifier).digest("base64url"),
  );
  assert.equal(flow.expiresAt, 1_000 + 10 * 60 * 1000);

  const encoded = serializeGoogleOAuthFlow(flow);
  assert.deepEqual(parseGoogleOAuthFlow(encoded, 2_000), flow);
  assert.equal(parseGoogleOAuthFlow(encoded, flow.expiresAt), null);
  assert.equal(
    parseGoogleOAuthFlow(
      serializeGoogleOAuthFlow({ ...flow, codeChallenge: "not-the-verifier-challenge" }),
      2_000,
    ),
    null,
  );
  assert.equal(parseGoogleOAuthFlow("not-valid-json"), null);
  assert.equal(parseGoogleOAuthFlow("x".repeat(2000), 2_000), null);
  assert.equal(parseGoogleOAuthFlow(serializeGoogleOAuthFlow({ ...flow, expiresAt: 999 }), 2_000), null);
});

test("timing-safe string comparison behaves like equality", () => {
  assert.equal(safeEqualString("abc", "abc"), true);
  assert.equal(safeEqualString("abc", "abd"), false);
  assert.equal(safeEqualString("abc", "abcd"), false);
});
