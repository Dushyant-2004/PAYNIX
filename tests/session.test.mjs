import { beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

process.env.NODE_ENV = "production";

const cookieWrites = [];
let cookieValues = new Map();
let trustedAccountChecks = [];

const cookieStore = {
  get(name) {
    const value = cookieValues.get(name);
    return value === undefined ? undefined : { value };
  },
  set(name, value, options) {
    cookieWrites.push({ name, value, options });
    if (options?.maxAge === 0) cookieValues.delete(name);
    else cookieValues.set(name, value);
  },
};

mock.module("next/headers", {
  namedExports: { cookies: async () => cookieStore },
});
mock.module("@/lib/db/mongodb", {
  namedExports: { connectToDatabase: async () => {} },
});
mock.module("@/lib/auth/trusted", {
  namedExports: {
    revokeTrustedEmailOnAccountSwitch: async (userId) => {
      trustedAccountChecks.push(String(userId));
    },
  },
});

const { SessionModel } = await import("@/lib/db/models/session.model");
const { UserModel } = await import("@/lib/db/models/user.model");
const session = await import("@/lib/auth/session");

const SECRET = process.env.SESSION_SECRET;
const PROD_COOKIE = "__Host-paynix_session";
const LEGACY_COOKIE = "paynix_session";

function hashToken(token) {
  return createHash("sha256").update(`${SECRET}:${token}`).digest("hex");
}

let createCalls;
let updateManyCalls;
let updateOneCalls;
let findOneResults;
let findOneFilters;
let userByIdResult;
let lastUserIdSelect;

beforeEach(() => {
  cookieWrites.length = 0;
  cookieValues = new Map();
  trustedAccountChecks = [];
  createCalls = [];
  updateManyCalls = [];
  updateOneCalls = [];
  findOneResults = [];
  findOneFilters = [];
  userByIdResult = null;
  lastUserIdSelect = null;

  SessionModel.create = async (input) => {
    createCalls.push(input);
    return input;
  };
  SessionModel.updateMany = async (filter, update) => {
    updateManyCalls.push({ filter, update });
    return { acknowledged: true };
  };
  SessionModel.updateOne = async (filter, update) => {
    updateOneCalls.push({ filter, update });
    return { acknowledged: true };
  };
  SessionModel.findOne = (filter) => {
    findOneFilters.push(filter);
    const result = findOneResults.shift() ?? null;
    return { select: async () => result };
  };
  UserModel.findById = (id) => ({
    select: async (fields) => {
      lastUserIdSelect = { id, fields };
      return userByIdResult;
    },
  });
});

test("production session creation uses a __Host- cookie and rotates existing sessions", async () => {
  cookieValues.set(LEGACY_COOKIE, "old-legacy-token");
  cookieValues.set(PROD_COOKIE, "old-prod-token");

  await session.createSession("user-1");

  assert.deepEqual(trustedAccountChecks, ["user-1"]);
  assert.equal(session.SESSION_COOKIE_NAME, PROD_COOKIE);
  assert.equal(updateManyCalls.length, 1);
  const revokedHashes = updateManyCalls[0].filter.tokenHash.$in;
  assert.deepEqual(revokedHashes.sort(), [hashToken("old-prod-token"), hashToken("old-legacy-token")].sort());

  assert.equal(createCalls.length, 1);
  assert.equal(createCalls[0].userId, "user-1");
  assert.equal(createCalls[0].revokedAt, undefined);
  assert.ok(createCalls[0].lastSeenAt instanceof Date);
  assert.ok(createCalls[0].expiresAt.getTime() > Date.now() + 6 * 24 * 60 * 60 * 1000);

  const newCookie = cookieWrites.find((write) => write.name === PROD_COOKIE && write.value);
  assert.ok(newCookie);
  assert.equal(newCookie.options.httpOnly, true);
  assert.equal(newCookie.options.secure, true);
  assert.equal(newCookie.options.sameSite, "lax");
  assert.equal(newCookie.options.path, "/");
  assert.equal(hashToken(newCookie.value), createCalls[0].tokenHash);

  const clearedLegacy = cookieWrites.find(
    (write) => write.name === LEGACY_COOKIE && write.options?.maxAge === 0,
  );
  assert.ok(clearedLegacy);
});

test("session lookup enforces idle timeout and accepts a legacy cookie fallback", async () => {
  cookieValues.set(PROD_COOKIE, "stale-token");
  cookieValues.set(LEGACY_COOKIE, "legacy-token");
  const recentActivity = new Date();
  const sessionDoc = {
    _id: "session-1",
    userId: "user-1",
    lastSeenAt: new Date(Date.now() - 10 * 60 * 1000),
  };
  findOneResults = [null, sessionDoc];
  userByIdResult = {
    _id: "user-1",
    name: "Test User",
    email: "user@example.com",
    emailVerified: true,
  };

  const user = await session.getAuthenticatedUser();
  assert.equal(user._id, "user-1");
  assert.equal(findOneFilters.length, 2);
  assert.equal(findOneFilters[0].tokenHash, hashToken("stale-token"));
  assert.equal(findOneFilters[1].tokenHash, hashToken("legacy-token"));
  assert.equal(findOneFilters[0].revokedAt, null);
  assert.ok(findOneFilters[0].$or);
  assert.ok(findOneFilters[0].$or[0].lastSeenAt.$gt instanceof Date);
  assert.ok(recentActivity);

  // Old lastSeenAt triggers a throttled activity write.
  assert.equal(updateOneCalls.length, 1);
  assert.equal(updateOneCalls[0].filter._id, "session-1");
  assert.ok(updateOneCalls[0].update.$set.lastSeenAt instanceof Date);
  assert.deepEqual(lastUserIdSelect.id, "user-1");
});

test("idle or revoked sessions resolve to unauthenticated", async () => {
  cookieValues.set(PROD_COOKIE, "expired-token");
  findOneResults = [null];
  assert.equal(await session.getAuthenticatedUser(), null);
  assert.equal(updateOneCalls.length, 0);
  assert.equal(findOneFilters[0].tokenHash, hashToken("expired-token"));
});

test("sessions for unverified accounts are revoked and resolve as unauthenticated", async () => {
  cookieValues.set(PROD_COOKIE, "unverified-session");
  findOneResults = [{ _id: "session-unverified", userId: "user-1", lastSeenAt: new Date() }];
  userByIdResult = {
    _id: "user-1",
    name: "Unverified",
    email: "unverified@example.com",
    emailVerified: false,
  };

  assert.equal(await session.getAuthenticatedUser(), null);
  assert.equal(updateOneCalls.length, 1);
  assert.equal(updateOneCalls[0].filter._id, "session-unverified");
  assert.ok(updateOneCalls[0].update.$set.revokedAt instanceof Date);
});

test("logout revokes all session tokens from cookies and clears both cookies", async () => {
  cookieValues.set(PROD_COOKIE, "prod-token");
  cookieValues.set(LEGACY_COOKIE, "legacy-token");

  await session.revokeCurrentSession();

  assert.equal(updateManyCalls.length, 1);
  const revokedHashes = updateManyCalls[0].filter.tokenHash.$in;
  assert.equal(revokedHashes.length, 2);
  assert.ok(revokedHashes.includes(hashToken("prod-token")));
  assert.ok(revokedHashes.includes(hashToken("legacy-token")));
  assert.equal(updateManyCalls[0].update.$set.revokedAt instanceof Date, true);

  for (const name of [PROD_COOKIE, LEGACY_COOKIE]) {
    const cleared = cookieWrites.find(
      (write) => write.name === name && write.value === "" && write.options?.maxAge === 0,
    );
    assert.ok(cleared, `expected ${name} to be cleared`);
    assert.equal(cleared.options.secure, true);
    assert.equal(cleared.options.httpOnly, true);
  }
});

test("logout clears session cookies when server-side revocation fails", async () => {
  cookieValues.set(PROD_COOKIE, "session-token");
  SessionModel.updateMany = async () => {
    throw new Error("database unavailable");
  };

  await assert.rejects(session.revokeCurrentSession());

  assert.equal(cookieValues.has(PROD_COOKIE), false);
  assert.equal(cookieValues.has(LEGACY_COOKIE), false);
});
