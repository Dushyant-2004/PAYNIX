import { beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

const ORIGIN = "http://localhost:3000";
const DUMMY_HASH = "$2b$12$dummy-hash-for-tests";
const verifyCalls = [];
const createdSessions = [];
let currentUser = null;

mock.module("@/lib/db/mongodb", {
  namedExports: { connectToDatabase: async () => {} },
});
mock.module("@/lib/auth/password", {
  namedExports: {
    DUMMY_PASSWORD_HASH: DUMMY_HASH,
    verifyPassword: async (password, hash) => {
      verifyCalls.push({ password, hash });
      return hash === "stored-hash" && password === "correct-password";
    },
  },
});
mock.module("@/lib/auth/session", {
  namedExports: {
    createSession: async (userId) => {
      createdSessions.push(userId);
    },
  },
});

const { UserModel } = await import("@/lib/db/models/user.model");
UserModel.findOne = () => ({
  select: async () => currentUser,
});

const { resetRateLimitStore, setRateLimitStore, memoryRateLimitStore } = await import(
  "@/lib/security/rate-limit"
);
const loginRoute = await import("@/app/api/auth/login/route");
const registerRoute = await import("@/app/api/auth/register/route");

function postLogin(body) {
  return new Request(`${ORIGIN}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: ORIGIN },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  verifyCalls.length = 0;
  createdSessions.length = 0;
  currentUser = null;
  resetRateLimitStore();
  setRateLimitStore(memoryRateLimitStore);
});

test("public registration API is disabled without revealing account existence", async () => {
  const response = await registerRoute.POST();
  assert.equal(response.status, 410);
  const body = await response.json();
  assert.equal(body.error.code, "REGISTRATION_DISABLED");
});

test("password login performs a dummy comparison for unknown or passwordless accounts", async () => {
  const unknown = await loginRoute.POST(
    postLogin({ email: "missing@example.com", password: "whatever-password" }),
  );
  const unknownBody = await unknown.json();
  assert.equal(unknown.status, 401);
  assert.equal(unknownBody.error.code, "INVALID_CREDENTIALS");
  assert.deepEqual(verifyCalls[0], {
    password: "whatever-password",
    hash: DUMMY_HASH,
  });

  verifyCalls.length = 0;
  currentUser = { _id: "u1", name: "Passwordless", email: "user@example.com" };
  const passwordless = await loginRoute.POST(
    postLogin({ email: "user@example.com", password: "whatever-password" }),
  );
  assert.equal(passwordless.status, 401);
  assert.deepEqual(await passwordless.json(), unknownBody);
  assert.deepEqual(verifyCalls[0], {
    password: "whatever-password",
    hash: DUMMY_HASH,
  });
  assert.equal(createdSessions.length, 0);
});

test("wrong password response matches unknown account and does not create a session", async () => {
  const unknown = await loginRoute.POST(
    postLogin({ email: "missing@example.com", password: "wrong-password" }),
  );
  const unknownBody = await unknown.json();

  verifyCalls.length = 0;
  currentUser = {
    _id: "u1",
    name: "Known",
    email: "known@example.com",
    emailVerified: true,
    passwordHash: "stored-hash",
  };
  const wrong = await loginRoute.POST(
    postLogin({ email: "known@example.com", password: "wrong-password" }),
  );
  assert.equal(wrong.status, 401);
  assert.deepEqual(await wrong.json(), unknownBody);
  assert.equal(verifyCalls[0].hash, "stored-hash");
  assert.equal(createdSessions.length, 0);
});

test("existing password accounts can still sign in", async () => {
  currentUser = {
    _id: "u1",
    name: "Known",
    email: "known@example.com",
    emailVerified: true,
    passwordHash: "stored-hash",
  };
  const response = await loginRoute.POST(
    postLogin({ email: "known@example.com", password: "correct-password" }),
  );
  assert.equal(response.status, 200);
  assert.equal((await response.json()).user.id, "u1");
  assert.deepEqual(createdSessions, ["u1"]);
});

test("password login requires a verified email without revealing account status", async () => {
  currentUser = {
    _id: "u1",
    name: "Unverified",
    email: "unverified@example.com",
    emailVerified: false,
    passwordHash: "stored-hash",
  };
  const response = await loginRoute.POST(
    postLogin({ email: "unverified@example.com", password: "correct-password" }),
  );
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error.code, "INVALID_CREDENTIALS");
  assert.deepEqual(createdSessions, []);
  assert.deepEqual(verifyCalls, [{ password: "correct-password", hash: "stored-hash" }]);
});

test("login attempts are rate limited per IP and normalized email", async () => {
  for (let index = 0; index < 8; index += 1) {
    const response = await loginRoute.POST(
      postLogin({ email: "limited@example.com", password: "wrong-password" }),
    );
    assert.equal(response.status, 401);
  }
  const blocked = await loginRoute.POST(
    postLogin({ email: "LIMITED@example.com", password: "wrong-password" }),
  );
  assert.equal(blocked.status, 429);
  assert.equal((await blocked.json()).error.code, "RATE_LIMITED");
  assert.equal(verifyCalls.length, 8);
});
