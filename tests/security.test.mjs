import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import {
  createTrustedToken,
  DEFAULT_TRUSTED_DEVICE_TTL_SECONDS,
  getTrustedDeviceTtlSeconds,
  hashTrustedTokenId,
  verifyTrustedToken,
} from "@/lib/auth/trusted-token";
import {
  enforceRateLimit,
  getClientIp,
  memoryRateLimitStore,
  resetRateLimitStore,
  setRateLimitStore,
} from "@/lib/security/rate-limit";

function requestWithForwardedFor(value) {
  return new Request("http://localhost:3000/api/auth/otp/send", {
    method: "POST",
    headers: value === undefined ? undefined : { "x-forwarded-for": value },
  });
}

beforeEach(() => {
  resetRateLimitStore();
  setRateLimitStore(memoryRateLimitStore);
  delete process.env.TRUSTED_PROXY_HOPS;
  delete process.env.TRUSTED_DEVICE_TTL_SECONDS;
});

test("trusted-device token verifies, expires, and rejects tampering", () => {
  const nowMs = 1_700_000_000_000;
  const { token, payload } = createTrustedToken("User@Example.com", nowMs, 600);
  assert.equal(payload.email, "user@example.com");
  assert.equal(payload.exp - payload.iat, 600);
  assert.ok(payload.jti.length >= 16);
  assert.equal(verifyTrustedToken(token, nowMs + 1000)?.email, "user@example.com");
  assert.equal(verifyTrustedToken(token, nowMs + 601 * 1000), null);

  const [encoded, signature] = token.split(".");
  const replacement = signature.endsWith("A") ? "B" : "A";
  assert.equal(verifyTrustedToken(`${encoded}.${signature.slice(0, -1)}${replacement}`, nowMs), null);
  assert.equal(verifyTrustedToken(`${encoded.slice(0, -1)}A.${signature}`, nowMs), null);
  assert.equal(verifyTrustedToken("garbage", nowMs), null);
  assert.equal(verifyTrustedToken(undefined, nowMs), null);
  assert.equal(verifyTrustedToken("a".repeat(2000), nowMs), null);

  assert.notEqual(hashTrustedTokenId(payload.jti), payload.jti);
  assert.equal(hashTrustedTokenId(payload.jti), hashTrustedTokenId(payload.jti));

  const previousSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = "another-secret-that-is-long-enough-123456";
  try {
    assert.equal(verifyTrustedToken(token, nowMs), null);
  } finally {
    process.env.SESSION_SECRET = previousSecret;
  }
});

test("trusted-device lifetime is configurable and clamped", () => {
  assert.equal(getTrustedDeviceTtlSeconds(), DEFAULT_TRUSTED_DEVICE_TTL_SECONDS);
  process.env.TRUSTED_DEVICE_TTL_SECONDS = "900";
  assert.equal(getTrustedDeviceTtlSeconds(), 900);
  process.env.TRUSTED_DEVICE_TTL_SECONDS = "not-a-number";
  assert.equal(getTrustedDeviceTtlSeconds(), DEFAULT_TRUSTED_DEVICE_TTL_SECONDS);
  process.env.TRUSTED_DEVICE_TTL_SECONDS = "999999999";
  assert.equal(getTrustedDeviceTtlSeconds(), 30 * 24 * 60 * 60);
});

test("client IP ignores forwarding headers unless trusted proxy hops are configured", () => {
  assert.equal(getClientIp(requestWithForwardedFor("203.0.113.9")), "unknown");

  process.env.TRUSTED_PROXY_HOPS = "1";
  assert.equal(getClientIp(requestWithForwardedFor("203.0.113.9")), "203.0.113.9");
  assert.equal(getClientIp(requestWithForwardedFor("spoofed, 203.0.113.9")), "unknown");
  assert.equal(getClientIp(requestWithForwardedFor("203.0.113.9, 203.0.113.9")), "unknown");
  assert.equal(getClientIp(requestWithForwardedFor("203.0.113.9,".repeat(100))), "unknown");
  assert.equal(getClientIp(requestWithForwardedFor("not-an-ip")), "unknown");
  assert.equal(getClientIp(requestWithForwardedFor("203.0.113.9, also-not-an-ip")), "unknown");
  assert.equal(getClientIp(requestWithForwardedFor(undefined)), "unknown");
  assert.equal(getClientIp(requestWithForwardedFor("2001:db8::1")), "2001:db8::1");

  process.env.TRUSTED_PROXY_HOPS = "2";
  assert.equal(
    getClientIp(requestWithForwardedFor("198.51.100.1, 203.0.113.5, 10.0.0.1")),
    "203.0.113.5",
  );
  assert.equal(getClientIp(requestWithForwardedFor("203.0.113.5")), "unknown");

  process.env.TRUSTED_PROXY_HOPS = "invalid";
  assert.equal(getClientIp(requestWithForwardedFor("203.0.113.9")), "unknown");
  process.env.TRUSTED_PROXY_HOPS = "11";
  assert.equal(getClientIp(requestWithForwardedFor("203.0.113.9")), "unknown");
});

test("rate limiting enforces IP and per-email buckets with hashed subject keys", async () => {
  process.env.TRUSTED_PROXY_HOPS = "1";
  const request = (ip) => requestWithForwardedFor(ip);

  await enforceRateLimit(request("203.0.113.1"), "login", 2, 60_000, "User@Example.com");
  await enforceRateLimit(request("203.0.113.1"), "login", 2, 60_000, "user@example.com");
  await assert.rejects(
    enforceRateLimit(request("203.0.113.2"), "login", 2, 60_000, "USER@example.com"),
    (error) => error.status === 429 && error.code === "RATE_LIMITED",
  );
  await enforceRateLimit(request("203.0.113.2"), "login", 2, 60_000, "other@example.com");

  const capturedKeys = [];
  setRateLimitStore({
    async increment(key) {
      capturedKeys.push(key);
      return 1;
    },
  });
  await enforceRateLimit(request("203.0.113.3"), "otp-send", 5, 60_000, "Secret@Example.com");
  assert.equal(capturedKeys.length, 2);
  assert.ok(capturedKeys.every((key) => !key.includes("secret@example.com")));
});

test("malformed forwarding headers fall back to a shared bucket", async () => {
  process.env.TRUSTED_PROXY_HOPS = "1";
  await enforceRateLimit(requestWithForwardedFor("bad-ip-1"), "otp-send", 1);
  await assert.rejects(
    enforceRateLimit(requestWithForwardedFor("bad-ip-2"), "otp-send", 1),
    (error) => error.status === 429,
  );
});

test("unknown-IP limits can be isolated by a server-issued client subject", async () => {
  const keys = [];
  setRateLimitStore({
    async increment(key, _windowMs, now) {
      keys.push(key);
      return memoryRateLimitStore.increment(key, 1_000, now);
    },
  });
  const request = requestWithForwardedFor(undefined);
  const options = { skipUnknownIp: true };

  await enforceRateLimit(request, "google-start", 1, 60_000, "client-a", options);
  await enforceRateLimit(request, "google-start", 1, 60_000, "client-b", options);
  await assert.rejects(
    enforceRateLimit(request, "google-start", 1, 60_000, "client-a", options),
    (error) => error.status === 429 && error.code === "RATE_LIMITED",
  );
  assert.equal(keys.length, 3);
  assert.ok(keys.every((key) => !key.includes(":ip:unknown")));
});

test("unknown-IP limiting cannot be skipped without a stable subject", async () => {
  await assert.rejects(
    enforceRateLimit(requestWithForwardedFor(undefined), "google-start", 1, 60_000, undefined, {
      skipUnknownIp: true,
    }),
    /subject is required/i,
  );
});
