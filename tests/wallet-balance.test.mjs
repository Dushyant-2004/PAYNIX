import { beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

const ORIGIN = "http://localhost:3000";
const ADDRESS_A = "0x52908400098527886E0F7030069857D2E4169EE7";
const ADDRESS_B = "0x8617E340B3D01FA5F11F306F4090FD50E238070D";
const ADDRESS_C = "0xde709f2102306220921060314715629080e2fb77";

let authUser;
let authError;
let getBalanceImpl;
let getBalanceCalls = [];

const actualViem = await import("viem");

mock.module("viem", {
  namedExports: {
    createPublicClient: () => ({
      getBalance: async (args) => {
        getBalanceCalls.push(args);
        return getBalanceImpl(args);
      },
    }),
    fallback: actualViem.fallback,
    http: actualViem.http,
    formatEther: actualViem.formatEther,
    getAddress: actualViem.getAddress,
  },
});
mock.module("@/lib/db/mongodb", {
  namedExports: { connectToDatabase: async () => {} },
});
mock.module("@/lib/auth/authorization", {
  namedExports: {
    requireOnboardedUser: async () => {
      if (authError) throw authError;
      return authUser;
    },
    requireAuthenticatedUser: async () => authUser,
  },
});

const { ApiError } = await import("@/lib/api/api-error");
const { resetRateLimitStore, setRateLimitStore, memoryRateLimitStore } = await import(
  "@/lib/security/rate-limit"
);
const balanceRoute = await import("@/app/api/wallet/balance/route");

beforeEach(() => {
  resetRateLimitStore();
  setRateLimitStore(memoryRateLimitStore);
  getBalanceCalls = [];
  authError = null;
  getBalanceImpl = async () => 1_500_000_000_000_000_000n;
  authUser = {
    _id: "user-1",
    name: "Test User",
    email: "user@example.com",
    walletAddress: ADDRESS_A,
    walletVerified: true,
  };
});

test("unauthenticated requests return 401 before rate limiting or RPC access", async () => {
  authError = new ApiError(401, "Please sign in to continue.", "UNAUTHENTICATED");

  const response = await balanceRoute.GET(new Request(`${ORIGIN}/api/wallet/balance`));

  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), {
    error: { code: "UNAUTHENTICATED", message: "Please sign in to continue." },
  });
  assert.equal(getBalanceCalls.length, 0);
});

test("balance uses only the server-stored wallet address and caches for a short window", async () => {
  const response = await balanceRoute.GET(
    new Request(`${ORIGIN}/api/wallet/balance?address=${ADDRESS_B}`, { method: "GET" }),
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.balance.address.toLowerCase(), ADDRESS_A.toLowerCase());
  assert.equal(body.balance.formatted, "1.5");
  assert.equal(body.balance.wei, "1500000000000000000");
  assert.equal(body.balance.symbol, "tBNB");
  assert.equal(body.balance.chainId, 97);
  assert.deepEqual(getBalanceCalls.map((call) => call.address.toLowerCase()), [ADDRESS_A.toLowerCase()]);

  const cached = await balanceRoute.GET(
    new Request(`${ORIGIN}/api/wallet/balance?address=${ADDRESS_B}`, { method: "GET" }),
  );
  assert.equal(cached.status, 200);
  assert.equal(getBalanceCalls.length, 1);
});

test("balance rejects accounts without a valid stored verified wallet", async () => {
  authUser = { ...authUser, walletAddress: "", walletVerified: false };
  const missing = await balanceRoute.GET(new Request(`${ORIGIN}/api/wallet/balance?address=${ADDRESS_B}`));
  assert.equal(missing.status, 409);
  assert.equal((await missing.json()).error.code, "WALLET_REQUIRED");

  authUser = { ...authUser, walletAddress: "0x1234", walletVerified: true };
  const invalid = await balanceRoute.GET(new Request(`${ORIGIN}/api/wallet/balance?address=${ADDRESS_B}`));
  assert.equal(invalid.status, 409);
  assert.equal((await invalid.json()).error.code, "WALLET_REQUIRED");
  assert.equal(getBalanceCalls.length, 0);
});

test("RPC failures return a generic unavailable error and are not cached", async () => {
  authUser = { ...authUser, walletAddress: ADDRESS_B };
  let failures = 0;
  getBalanceImpl = async () => {
    if (failures === 0) {
      failures += 1;
      throw new Error("rpc down");
    }
    return 2_000_000_000_000_000_000n;
  };

  const failed = await balanceRoute.GET(new Request(`${ORIGIN}/api/wallet/balance`));
  assert.equal(failed.status, 502);
  const failedBody = await failed.json();
  assert.equal(failedBody.error.code, "BALANCE_UNAVAILABLE");
  assert.equal(failedBody.error.message, "Couldn't load the live wallet balance. Try again shortly.");
  assert.doesNotMatch(JSON.stringify(failedBody), /rpc down/i);

  const recovered = await balanceRoute.GET(new Request(`${ORIGIN}/api/wallet/balance`));
  assert.equal(recovered.status, 200);
  assert.equal((await recovered.json()).balance.formatted, "2");
  assert.equal(getBalanceCalls.length, 2);
});

test("balance requests are rate limited per IP and account", async () => {
  authUser = { ...authUser, walletAddress: ADDRESS_C };
  for (let index = 0; index < 30; index += 1) {
    const response = await balanceRoute.GET(new Request(`${ORIGIN}/api/wallet/balance`));
    assert.equal(response.status, 200);
  }
  const limited = await balanceRoute.GET(new Request(`${ORIGIN}/api/wallet/balance`));
  assert.equal(limited.status, 429);
  assert.equal((await limited.json()).error.code, "RATE_LIMITED");
});

test("rate-limit storage failures return a generic server error without leaking details", async () => {
  setRateLimitStore({
    async increment() {
      throw new Error("MongoServerSelectionError: private connection details");
    },
  });

  const response = await balanceRoute.GET(new Request(`${ORIGIN}/api/wallet/balance`));

  assert.equal(response.status, 500);
  const body = await response.json();
  assert.deepEqual(body, {
    error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred." },
  });
  assert.doesNotMatch(JSON.stringify(body), /MongoServerSelectionError|private connection details/i);
  assert.equal(getBalanceCalls.length, 0);
});
