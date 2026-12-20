import { beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

const ORIGIN = "http://localhost:3000";
const ADDRESS = "0x52908400098527886E0F7030069857D2E4169EE7";
const NONCE = "0123456789abcdef0123456789abcdef";
const SIGNATURE = `0x${"a".repeat(130)}`;
let nonceActive;
let nonceRecord;
let lookupFilter;
let atomicFilter;
let userUpdates;
let simulateExpiredAtConsume;
let recoveredAddress;

const viem = await import("viem");
mock.module("viem", {
  namedExports: {
    getAddress: viem.getAddress,
    recoverMessageAddress: async () => recoveredAddress,
  },
});
mock.module("@/lib/db/mongodb", {
  namedExports: { connectToDatabase: async () => {} },
});
mock.module("@/lib/auth/authorization", {
  namedExports: {
    requireAuthenticatedUser: async () => ({ _id: "user-1" }),
  },
});

const { WalletNonceModel } = await import("@/lib/db/models/wallet-nonce.model");
const { UserModel } = await import("@/lib/db/models/user.model");
const { memoryRateLimitStore, resetRateLimitStore, setRateLimitStore } = await import(
  "@/lib/security/rate-limit"
);
const verifyRoute = await import("@/app/api/wallet/verify/route");

beforeEach(() => {
  resetRateLimitStore();
  setRateLimitStore(memoryRateLimitStore);
  nonceActive = true;
  nonceRecord = {
    _id: "nonce-1",
    userId: "user-1",
    address: ADDRESS.toLowerCase(),
    chainId: 97,
    domain: "localhost:3000",
    issuedAt: new Date(),
    expiresAt: new Date(Date.now() + 5 * 60_000),
    consumedAt: null,
  };
  atomicFilter = null;
  lookupFilter = null;
  userUpdates = [];
  simulateExpiredAtConsume = false;
  recoveredAddress = ADDRESS;
  WalletNonceModel.findOne = async (filter) => {
    lookupFilter = filter;
    return nonceRecord.userId === filter.userId ? nonceRecord : null;
  };
  WalletNonceModel.findOneAndUpdate = async (filter, update, options) => {
    atomicFilter = filter;
    assert.ok(update.$set.consumedAt instanceof Date);
    assert.equal(options.new, true);
    if (!nonceActive || simulateExpiredAtConsume) return null;
    nonceActive = false;
    return { ...nonceRecord, consumedAt: update.$set.consumedAt };
  };
  UserModel.findOneAndUpdate = () => ({
    select: async () => {
      userUpdates.push(true);
      return {
        _id: "user-1",
        walletAddress: ADDRESS,
        walletVerified: true,
        walletVerifiedAt: new Date(),
        walletChainId: 97,
        walletProvider: "MetaMask",
      };
    },
  });
});

function postVerify() {
  return new Request(`${ORIGIN}/api/wallet/verify`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: ORIGIN,
    },
    body: JSON.stringify({ address: ADDRESS, chainId: 97, nonce: NONCE, signature: SIGNATURE }),
  });
}

test("wallet nonce consumption atomically checks expiry", async () => {
  simulateExpiredAtConsume = true;

  const response = await verifyRoute.POST(postVerify());

  assert.equal(response.status, 400);
  assert.equal((await response.json()).error.code, "NONCE_USED");
  assert.ok(atomicFilter.expiresAt.$gt instanceof Date);
  assert.equal(userUpdates.length, 0);
});

test("concurrent wallet verification requests consume one nonce only once", async () => {
  const responses = await Promise.all([
    verifyRoute.POST(postVerify()),
    verifyRoute.POST(postVerify()),
  ]);

  assert.deepEqual(responses.map((response) => response.status).sort(), [200, 400]);
  assert.equal(userUpdates.length, 1);
});

test("wallet verification rejects signatures recovered to a different address", async () => {
  recoveredAddress = "0x8617E340B3D01FA5F11F306F4090FD50E238070D";

  const response = await verifyRoute.POST(postVerify());

  assert.equal(response.status, 400);
  assert.equal((await response.json()).error.code, "INVALID_SIGNATURE");
  assert.equal(atomicFilter, null);
  assert.equal(userUpdates.length, 0);
});

test("wallet nonces are scoped to the authenticated user", async () => {
  nonceRecord.userId = "another-user";

  const response = await verifyRoute.POST(postVerify());

  assert.equal(response.status, 400);
  assert.equal((await response.json()).error.code, "NONCE_EXPIRED");
  assert.equal(lookupFilter.userId, "user-1");
  assert.equal(userUpdates.length, 0);
});

test("wallet verification rejects a wallet already connected to another mail account", async () => {
  UserModel.findOneAndUpdate = () => ({
    select: async () => {
      userUpdates.push(true);
      const error = new Error("duplicate wallet");
      error.code = 11000;
      throw error;
    },
  });

  const response = await verifyRoute.POST(postVerify());

  assert.equal(response.status, 409);
  const body = await response.json();
  assert.equal(body.error.code, "WALLET_IN_USE");
  assert.equal(
    body.error.message,
    "Wallet has been connected to other mail account. You cannot connect to this wallet. Use another wallet to proceed.",
  );
});
