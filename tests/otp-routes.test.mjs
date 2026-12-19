import { beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { installOtpModelFake } from "./helpers/otp-fake.mjs";

const ORIGIN = "http://localhost:3000";
const sentEmails = [];
const createdSessions = [];
const resolvedEmails = [];
let mockedTrustedEmail = null;
let trustedUser = null;
let mockedPendingGoogle = null;
const resolvedGoogleIdentities = [];
let pendingGoogleCleared = 0;

mock.module("@/lib/db/mongodb", {
  namedExports: { connectToDatabase: async () => {} },
});
mock.module("@/lib/auth/session", {
  namedExports: {
    createSession: async (userId) => {
      createdSessions.push(userId);
    },
  },
});
mock.module("@/lib/auth/google-pending", {
  namedExports: {
    getPendingGoogleIdentity: async () => mockedPendingGoogle,
    clearPendingGoogleIdentity: async () => {
      pendingGoogleCleared += 1;
      mockedPendingGoogle = null;
    },
  },
});
mock.module("@/lib/auth/trusted", {
  namedExports: {
    getTrustedEmail: async () => mockedTrustedEmail,
    setTrustedEmail: async () => {},
    clearTrustedEmail: async () => {},
  },
});
mock.module("@/lib/auth/users", {
  namedExports: {
    findOrCreateEmailUser: async (email) => {
      resolvedEmails.push(email);
      return {
        _id: "user-1",
        name: "Test User",
        email,
      };
    },
    resolveGoogleUser: async (identity, options) => {
      resolvedGoogleIdentities.push({ identity, options });
      return {
        user: {
          _id: "google-user-1",
          name: identity.name ?? "Google User",
          email: identity.email,
        },
      };
    },
  },
});
mock.module("@/lib/mail/smtp", {
  namedExports: {
    sendOtpEmail: async (email, code) => {
      sentEmails.push({ email, code });
    },
  },
});

const { OtpModel } = await import("@/lib/db/models/otp.model");
const { UserModel } = await import("@/lib/db/models/user.model");
UserModel.findOne = async () => trustedUser;
const fake = installOtpModelFake(OtpModel);
const { hashOtpCode, OTP_MAX_ATTEMPTS } = await import("@/lib/auth/otp");
const { resetRateLimitStore, setRateLimitStore, memoryRateLimitStore } = await import(
  "@/lib/security/rate-limit"
);
const verifyRoute = await import("@/app/api/auth/otp/verify/route");
const sendRoute = await import("@/app/api/auth/otp/send/route");

function post(path, body, extraHeaders = {}) {
  return new Request(`${ORIGIN}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: ORIGIN,
      ...extraHeaders,
    },
    body: JSON.stringify(body),
  });
}

async function bodyOf(response) {
  return response.json();
}

function seedOtp(email, code, overrides = {}) {
  return fake.insert({
    email,
    codeHash: hashOtpCode(email, code),
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    ...overrides,
  });
}

beforeEach(() => {
  fake.reset();
  sentEmails.length = 0;
  createdSessions.length = 0;
  resolvedEmails.length = 0;
  mockedTrustedEmail = null;
  trustedUser = null;
  mockedPendingGoogle = null;
  resolvedGoogleIdentities.length = 0;
  pendingGoogleCleared = 0;
  resetRateLimitStore();
  setRateLimitStore(memoryRateLimitStore);
  delete process.env.TRUSTED_PROXY_HOPS;
});

test("otp verify rejects expired codes", async () => {
  const email = "expired@example.com";
  seedOtp(email, "123456", { expiresAt: new Date(Date.now() - 1000) });
  const response = await verifyRoute.POST(
    post("/api/auth/otp/verify", { email, code: "123456" }),
  );
  assert.equal(response.status, 400);
  assert.equal((await bodyOf(response)).error.code, "OTP_EXPIRED");
  assert.equal(createdSessions.length, 0);
  assert.equal(resolvedEmails.length, 0);
});

test("otp verify consumes a code once and rejects reuse", async () => {
  const email = "reuse@example.com";
  seedOtp(email, "123456");
  const first = await verifyRoute.POST(
    post("/api/auth/otp/verify", { email, code: "123456" }),
  );
  assert.equal(first.status, 200);
  const second = await verifyRoute.POST(
    post("/api/auth/otp/verify", { email, code: "123456" }),
  );
  assert.equal(second.status, 400);
  assert.equal((await bodyOf(second)).error.code, "OTP_EXPIRED");
  assert.equal(createdSessions.length, 1);
  assert.deepEqual(resolvedEmails, [email]);
});

test("concurrent verification of the same code succeeds exactly once", async () => {
  const email = "concurrent@example.com";
  seedOtp(email, "654321");
  const responses = await Promise.all([
    verifyRoute.POST(post("/api/auth/otp/verify", { email, code: "654321" })),
    verifyRoute.POST(post("/api/auth/otp/verify", { email, code: "654321" })),
    verifyRoute.POST(post("/api/auth/otp/verify", { email, code: "654321" })),
  ]);
  const statuses = responses.map((response) => response.status).sort();
  assert.deepEqual(statuses, [200, 400, 400]);
  assert.equal(createdSessions.length, 1);
  assert.equal(fake.all()[0].consumedAt instanceof Date, true);
});

test("otp attempt limit rejects further guesses including the correct code", async () => {
  const email = "attempts@example.com";
  seedOtp(email, "111111");
  for (let attempt = 0; attempt < OTP_MAX_ATTEMPTS; attempt += 1) {
    const response = await verifyRoute.POST(
      post("/api/auth/otp/verify", { email, code: "000000" }),
    );
    assert.equal(response.status, 401);
    assert.equal((await bodyOf(response)).error.code, "INVALID_OTP");
  }
  const locked = await verifyRoute.POST(
    post("/api/auth/otp/verify", { email, code: "111111" }),
  );
  assert.equal(locked.status, 429);
  assert.equal((await bodyOf(locked)).error.code, "OTP_LOCKED");
  assert.equal(createdSessions.length, 0);
  assert.equal(resolvedEmails.length, 0);
  assert.equal(fake.all()[0].attempts, OTP_MAX_ATTEMPTS);
});

test("concurrent wrong guesses cannot exceed the attempt limit", async () => {
  const email = "bruteforce@example.com";
  seedOtp(email, "999999");
  const responses = await Promise.all(
    Array.from({ length: 10 }, (_, index) =>
      verifyRoute.POST(
        post("/api/auth/otp/verify", { email, code: String(index).padStart(6, "0") }),
      ),
    ),
  );
  const statuses = responses.map((response) => response.status);
  assert.equal(statuses.filter((status) => status === 401).length, OTP_MAX_ATTEMPTS);
  assert.equal(statuses.filter((status) => status === 429).length, 5);
  assert.equal(fake.all()[0].attempts, OTP_MAX_ATTEMPTS);
  assert.equal(createdSessions.length, 0);
});

test("sending a new code supersedes the previous code and enforces cooldown", async () => {
  const email = "resend@example.com";
  const first = await sendRoute.POST(post("/api/auth/otp/send", { email }));
  assert.equal(first.status, 200);
  assert.equal(sentEmails.length, 1);
  assert.equal(fake.all().filter((doc) => doc.consumedAt === null).length, 1);

  const second = await sendRoute.POST(post("/api/auth/otp/send", { email }));
  assert.equal(second.status, 429);
  assert.equal((await bodyOf(second)).error.code, "OTP_COOLDOWN");

  fake.backdateLatest(email, 30_000);
  const third = await sendRoute.POST(post("/api/auth/otp/send", { email }));
  assert.equal(third.status, 200);
  assert.equal(sentEmails.length, 2);
  const active = fake.all().filter((doc) => doc.consumedAt === null);
  assert.equal(active.length, 1);

  const oldCode = sentEmails[0].code;
  const newCode = sentEmails[1].code;
  assert.notEqual(oldCode, newCode);
  const oldResponse = await verifyRoute.POST(
    post("/api/auth/otp/verify", { email, code: oldCode }),
  );
  assert.equal(oldResponse.status, 401);

  const newResponse = await verifyRoute.POST(
    post("/api/auth/otp/verify", { email, code: newCode }),
  );
  assert.equal(newResponse.status, 200);
  assert.equal(createdSessions.length, 1);
});

test("trusted-device sign-in does not bypass email verification for legacy accounts", async () => {
  const email = "legacy-unverified@example.com";
  mockedTrustedEmail = { email, userId: "user-1" };
  trustedUser = { _id: "user-1", email, emailVerified: false };

  const response = await sendRoute.POST(post("/api/auth/otp/send", { email }));

  assert.equal(response.status, 200);
  assert.deepEqual(await bodyOf(response), { sent: true });
  assert.equal(createdSessions.length, 0);
  assert.equal(sentEmails.length, 1);
});

test("pending Google sign-in sends OTP even with a trusted device cookie", async () => {
  const email = "google-trusted@example.com";
  mockedTrustedEmail = { email, userId: "user-1" };
  trustedUser = { _id: "user-1", email, emailVerified: true };
  mockedPendingGoogle = { sub: "google-sub-trusted", email, name: "Google User" };

  const response = await sendRoute.POST(post("/api/auth/otp/send", { email }));

  assert.equal(response.status, 200);
  assert.deepEqual(await bodyOf(response), { sent: true });
  assert.equal(createdSessions.length, 0);
  assert.equal(sentEmails.length, 1);
});

test("pending Google sign-in links the Google identity only after OTP verification", async () => {
  const email = "google-otp@example.com";
  mockedPendingGoogle = { sub: "google-sub-otp", email, name: "Google User" };
  seedOtp(email, "123456");

  const response = await verifyRoute.POST(
    post("/api/auth/otp/verify", { email, code: "123456" }),
  );

  assert.equal(response.status, 200);
  assert.equal(resolvedGoogleIdentities.length, 1);
  assert.equal(resolvedGoogleIdentities[0].identity.sub, "google-sub-otp");
  assert.equal(resolvedGoogleIdentities[0].options.emailOwnershipVerified, true);
  assert.equal(resolvedEmails.length, 0);
  assert.deepEqual(createdSessions, ["google-user-1"]);
  assert.equal(pendingGoogleCleared, 1);
});

test("OTP verify clears a pending Google prompt when a different email is verified", async () => {
  const email = "different@example.com";
  mockedPendingGoogle = { sub: "google-sub-other", email: "other@example.com" };
  seedOtp(email, "123456");

  const response = await verifyRoute.POST(
    post("/api/auth/otp/verify", { email, code: "123456" }),
  );

  assert.equal(response.status, 200);
  assert.equal(resolvedGoogleIdentities.length, 0);
  assert.deepEqual(resolvedEmails, [email]);
  assert.equal(pendingGoogleCleared, 1);
});

test("concurrent sends leave at most one active code", async () => {
  const email = "race-send@example.com";
  const responses = await Promise.all([
    sendRoute.POST(post("/api/auth/otp/send", { email })),
    sendRoute.POST(post("/api/auth/otp/send", { email })),
  ]);
  const statuses = responses.map((response) => response.status).sort();
  assert.deepEqual(statuses, [200, 429]);
  assert.equal(sentEmails.length, 1);
  assert.equal(fake.all().filter((doc) => doc.consumedAt === null).length, 1);
});

test("otp send rate limits by normalized email", async () => {
  const email = "limit@example.com";
  for (let index = 0; index < 5; index += 1) {
    const response = await sendRoute.POST(
      post("/api/auth/otp/send", { email: index % 2 === 0 ? email : email.toUpperCase() }),
    );
    assert.notEqual((await bodyOf(response)).error?.code, "RATE_LIMITED");
  }
  const sixth = await sendRoute.POST(post("/api/auth/otp/send", { email: "  LIMIT@Example.com " }));
  assert.equal(sixth.status, 429);
  assert.equal((await bodyOf(sixth)).error.code, "RATE_LIMITED");
});

test("spoofed forwarding headers cannot bypass IP rate limits when proxy hops are unset", async () => {
  for (let index = 0; index < 5; index += 1) {
    const response = await sendRoute.POST(
      post(
        "/api/auth/otp/send",
        { email: `user${index}@example.com` },
        { "X-Forwarded-For": `203.0.113.${index + 1}` },
      ),
    );
    assert.equal(response.status, 200);
  }
  const sixth = await sendRoute.POST(
    post(
      "/api/auth/otp/send",
      { email: "user5@example.com" },
      { "X-Forwarded-For": "198.51.100.99" },
    ),
  );
  assert.equal(sixth.status, 429);
  assert.equal((await bodyOf(sixth)).error.code, "RATE_LIMITED");
});
