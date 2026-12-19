import { test } from "node:test";
import assert from "node:assert/strict";
import {
  GOOGLE_PENDING_TTL_MS,
  parsePendingGoogle,
  serializePendingGoogle,
} from "@/lib/auth/google-pending";

const NOW = 1_800_000_000_000;
const identity = {
  sub: "google-subject-123",
  email: "User@Example.com",
  name: "Test User",
};

test("pending Google identity round-trips with normalized email and expiry", () => {
  const raw = serializePendingGoogle(identity, NOW);
  const parsed = parsePendingGoogle(raw, NOW + 1000);
  assert.deepEqual(parsed, {
    sub: identity.sub,
    email: "user@example.com",
    name: identity.name,
    exp: NOW + GOOGLE_PENDING_TTL_MS,
  });
});

test("pending Google identity rejects tampering, wrong shape, and expiry", () => {
  const raw = serializePendingGoogle(identity, NOW);
  const [encoded, signature] = raw.split(".");
  const tamperedPayload = Buffer.from(
    JSON.stringify({
      sub: "attacker-sub",
      email: "attacker@example.com",
      exp: NOW + GOOGLE_PENDING_TTL_MS,
    }),
  ).toString("base64url");

  assert.equal(parsePendingGoogle(`${tamperedPayload}.${signature}`, NOW), null);
  assert.equal(parsePendingGoogle(`${encoded}.bad-signature`, NOW), null);
  assert.equal(parsePendingGoogle("not-a-token", NOW), null);
  assert.equal(parsePendingGoogle(raw, NOW + GOOGLE_PENDING_TTL_MS + 1), null);
});
