import { beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

let cookieValues = new Map();
let record;
let updates = [];

const cookieStore = {
  get(name) {
    const value = cookieValues.get(name);
    return value === undefined ? undefined : { value };
  },
  set(name, value, options) {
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

const { TrustedDeviceModel } = await import("@/lib/db/models/trusted-device.model");
const { createTrustedToken, hashTrustedTokenId } = await import("@/lib/auth/trusted-token");
const { clearTrustedEmail, revokeTrustedEmailOnAccountSwitch } = await import("@/lib/auth/trusted");

beforeEach(() => {
  cookieValues = new Map();
  updates = [];
  record = null;
  TrustedDeviceModel.findOne = (filter) => ({
    select: async () => {
      assert.equal(filter.revokedAt, null);
      return record;
    },
  });
  TrustedDeviceModel.updateOne = async (filter, update) => {
    updates.push({ filter, update });
    return { acknowledged: true };
  };
});

function installTrustedCookie(userId) {
  const { token, payload } = createTrustedToken("trusted@example.com", Date.now(), 600);
  cookieValues.set("paynix_trusted_device", token);
  record = { userId };
  return hashTrustedTokenId(payload.jti);
}

test("account switching revokes and clears the previous account trusted-device token", async () => {
  const tokenHash = installTrustedCookie("old-user");

  await revokeTrustedEmailOnAccountSwitch("new-user");

  assert.equal(updates.length, 1);
  assert.equal(updates[0].filter.tokenHash, tokenHash);
  assert.ok(updates[0].update.$set.revokedAt instanceof Date);
  assert.equal(cookieValues.has("paynix_trusted_device"), false);
});

test("signing in to the same account preserves its trusted-device token", async () => {
  installTrustedCookie("same-user");

  await revokeTrustedEmailOnAccountSwitch("same-user");

  assert.equal(updates.length, 0);
  assert.equal(cookieValues.has("paynix_trusted_device"), true);
});

test("invalid trusted-device cookies are cleared during authentication", async () => {
  cookieValues.set("paynix_trusted_device", "invalid-token");

  await revokeTrustedEmailOnAccountSwitch("new-user");

  assert.equal(updates.length, 0);
  assert.equal(cookieValues.has("paynix_trusted_device"), false);
});

test("logout clears the trusted cookie even when server-side revocation fails", async () => {
  const tokenHash = installTrustedCookie("old-user");
  let filter;
  TrustedDeviceModel.updateOne = async (updateFilter) => {
    filter = updateFilter;
    throw new Error("database unavailable");
  };

  await assert.rejects(clearTrustedEmail());
  assert.equal(filter.tokenHash, tokenHash);
  assert.equal(cookieValues.has("paynix_trusted_device"), false);
});
