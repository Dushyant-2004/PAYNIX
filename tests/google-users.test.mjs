import { beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

mock.module("@/lib/db/mongodb", {
  namedExports: { connectToDatabase: async () => {} },
});

const { UserModel } = await import("@/lib/db/models/user.model");
const { SessionModel } = await import("@/lib/db/models/session.model");
const { findOrCreateEmailUser, resolveGoogleUser } = await import("@/lib/auth/users");

test("user schema enforces unique email and sparse unique Google subject indexes", () => {
  const email = UserModel.schema.path("email").options;
  const googleSub = UserModel.schema.path("googleSub").options;

  assert.equal(email.unique, true);
  assert.equal(email.sparse, undefined);
  assert.equal(googleSub.unique, true);
  assert.equal(googleSub.sparse, true);
});

let users = [];
let sequence = 0;
let sessionRevocations = [];

SessionModel.updateMany = async (filter, update) => {
  sessionRevocations.push({ filter, update });
  return { acknowledged: true };
};

function matches(doc, filter) {
  if (filter.email !== undefined && doc.email !== filter.email) return false;
  if (filter.googleSub !== undefined && doc.googleSub !== filter.googleSub) return false;
  if (filter._id !== undefined && doc._id !== filter._id) return false;
  if (filter.$or) {
    const ok = filter.$or.some((branch) => {
      if (branch.googleSub?.$exists === false) return doc.googleSub === undefined;
      if (branch.googleSub !== undefined) return doc.googleSub === branch.googleSub;
      return false;
    });
    if (!ok) return false;
  }
  return true;
}

function duplicateError() {
  const error = new Error("E11000 duplicate key");
  error.code = 11000;
  return error;
}

UserModel.findOne = async (filter) => {
  const found = users.find((doc) => matches(doc, filter));
  return found ? { ...found } : null;
};

UserModel.create = async (input) => {
  if (users.some((doc) => doc.email === input.email)) throw duplicateError();
  if (input.googleSub && users.some((doc) => doc.googleSub === input.googleSub)) throw duplicateError();
  sequence += 1;
  const user = {
    _id: `user-${sequence}`,
    emailVerified: false,
    googleSub: undefined,
    ...input,
  };
  users.push(user);
  return { ...user };
};

UserModel.findOneAndUpdate = async (filter, update) => {
  const found = users.find((doc) => matches(doc, filter));
  if (!found) return null;
  Object.assign(found, update.$set);
  return { ...found };
};

beforeEach(() => {
  users = [];
  sequence = 0;
  sessionRevocations = [];
});

test("OTP sign-in marks an existing unverified email as verified", async () => {
  users.push({
    _id: "user-existing",
    name: "Old Account",
    email: "legacy@example.com",
    emailVerified: false,
  });
  const user = await findOrCreateEmailUser("legacy@example.com");
  assert.equal(user.emailVerified, true);
  assert.ok(user.emailVerifiedAt instanceof Date);
  assert.equal(sessionRevocations.length, 1);
  assert.equal(sessionRevocations[0].filter.userId, "user-existing");
  assert.ok(sessionRevocations[0].update.$set.revokedAt instanceof Date);
});

test("OTP sign-in creates new accounts with a verified email", async () => {
  const user = await findOrCreateEmailUser("new@example.com");
  assert.equal(user.emailVerified, true);
  assert.equal(user.email, "new@example.com");
  assert.equal(sessionRevocations.length, 0);
});

test("Google sign-in creates a verified account bound to the immutable subject", async () => {
  const result = await resolveGoogleUser({
    sub: "google-sub-1",
    email: "New@Example.com",
    name: "New User",
  });
  assert.equal(result.error, undefined);
  assert.equal(result.user.email, "new@example.com");
  assert.equal(result.user.googleSub, "google-sub-1");
  assert.equal(result.user.emailVerified, true);
});

test("Google refuses to silently link an existing unverified email account", async () => {
  users.push({
    _id: "user-legacy",
    name: "Legacy",
    email: "victim@example.com",
    passwordHash: "hash",
    emailVerified: false,
  });
  const result = await resolveGoogleUser({
    sub: "google-sub-attacker",
    email: "victim@example.com",
  });
  assert.equal(result.error, "google_link_required");
  assert.equal(users[0].googleSub, undefined);
});

test("Google links an existing unverified account only after OTP proves email ownership", async () => {
  users.push({
    _id: "user-legacy",
    name: "Legacy",
    email: "legacy-otp@example.com",
    passwordHash: "hash",
    emailVerified: false,
  });
  const result = await resolveGoogleUser(
    { sub: "google-sub-verified-otp", email: "legacy-otp@example.com" },
    { emailOwnershipVerified: true },
  );
  assert.equal(result.error, undefined);
  assert.equal(result.user.googleSub, "google-sub-verified-otp");
  assert.equal(result.user.emailVerified, true);
  assert.equal(sessionRevocations.length, 1);
});

test("Google links an existing unverified account only from the authenticated session", async () => {
  users.push({
    _id: "user-legacy",
    name: "Legacy",
    email: "owner@example.com",
    emailVerified: false,
  });
  const blocked = await resolveGoogleUser(
    { sub: "google-sub-owner", email: "owner@example.com" },
    { authenticatedUserId: "different-user" },
  );
  assert.equal(blocked.error, "google_link_required");
  assert.equal(sessionRevocations.length, 0);

  const linked = await resolveGoogleUser(
    { sub: "google-sub-owner", email: "owner@example.com" },
    { authenticatedUserId: "user-legacy" },
  );
  assert.equal(linked.error, undefined);
  assert.equal(linked.user.googleSub, "google-sub-owner");
  assert.equal(linked.user.emailVerified, true);
  assert.equal(sessionRevocations.length, 1);
});

test("Google links a verified existing account and rejects a second Google identity", async () => {
  users.push({
    _id: "user-verified",
    name: "Verified",
    email: "verified@example.com",
    emailVerified: true,
  });
  const linked = await resolveGoogleUser({
    sub: "google-sub-first",
    email: "verified@example.com",
  });
  assert.equal(linked.error, undefined);
  assert.equal(linked.user.googleSub, "google-sub-first");
  assert.equal(sessionRevocations.length, 1);

  const conflict = await resolveGoogleUser({
    sub: "google-sub-second",
    email: "verified@example.com",
  });
  assert.equal(conflict.error, "google_conflict");
  assert.equal(users.length, 1);
  assert.equal(sessionRevocations.length, 1);
});

test("the same Google subject always resolves to the existing bound account", async () => {
  users.push({
    _id: "user-bound",
    name: "Bound",
    email: "old-email@example.com",
    emailVerified: true,
    googleSub: "google-sub-stable",
  });
  const result = await resolveGoogleUser({
    sub: "google-sub-stable",
    email: "new-email@example.com",
  });
  assert.equal(result.error, undefined);
  assert.equal(result.user._id, "user-bound");
  assert.equal(users.length, 1);
});
