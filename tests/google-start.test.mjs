import { beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

process.env.NODE_ENV = "development";

const cookieValues = new Map();
const cookieStore = {
  get(name) {
    const value = cookieValues.get(name);
    return value === undefined ? undefined : { value };
  },
  set(name, value) {
    cookieValues.set(name, value);
  },
};
const createdFlows = [];
let rateLimitKeys = [];
let rateLimitCounts = new Map();

mock.module("next/headers", {
  namedExports: { cookies: async () => cookieStore },
});
mock.module("@/lib/auth/google-oidc", {
  namedExports: {
    createGoogleOAuthFlow: () => ({
      state: "test-state",
      nonce: "test-nonce",
      codeVerifier: "test-code-verifier",
      codeChallenge: "test-code-challenge",
      expiresAt: Date.now() + 600_000,
    }),
    getGoogleOidcConfig: () => ({
      clientId: "test-client-id",
      clientSecret: "test-client-secret",
      redirectUri: "http://localhost:3000/api/auth/google/callback",
    }),
    hashGoogleOAuthFlowValue: (value) => `hash:${value}`,
    serializeGoogleOAuthFlow: () => "serialized-flow",
  },
});
mock.module("@/lib/db/mongodb", {
  namedExports: { connectToDatabase: async () => {} },
});
mock.module("@/lib/db/models/google-oauth-flow.model", {
  namedExports: {
    GoogleOAuthFlowModel: {
      create: async (flow) => {
        createdFlows.push(flow);
      },
    },
  },
});

const { ApiError } = await import("@/lib/api/api-error");
const { resetRateLimitStore, setRateLimitStore } = await import("@/lib/security/rate-limit");
const googleRoute = await import("@/app/api/auth/google/route");

function request() {
  return new Request("http://localhost:3000/api/auth/google");
}

beforeEach(() => {
  process.env.GOOGLE_CLIENT_ID = "test-client-id";
  process.env.GOOGLE_CLIENT_SECRET = "test-client-secret";
  cookieValues.clear();
  createdFlows.length = 0;
  rateLimitKeys = [];
  rateLimitCounts = new Map();
  resetRateLimitStore();
  setRateLimitStore({
    async increment(key) {
      rateLimitKeys.push(key);
      const count = (rateLimitCounts.get(key) ?? 0) + 1;
      rateLimitCounts.set(key, count);
      return count;
    },
  });
});

test("Google OAuth start rate limits unknown-IP browsers separately", async () => {
  const first = await googleRoute.GET(request());
  assert.equal(first.status, 307);
  assert.match(first.headers.get("location"), /^https:\/\/accounts\.google\.com\//);

  const clientCookieName = [...cookieValues.keys()].find((name) =>
    name.includes("rate_limit_client"),
  );
  assert.ok(clientCookieName);
  const firstClientId = cookieValues.get(clientCookieName);
  cookieValues.delete(clientCookieName);

  const second = await googleRoute.GET(request());
  assert.equal(second.status, 307);
  assert.match(second.headers.get("location"), /^https:\/\/accounts\.google\.com\//);
  assert.notEqual(cookieValues.get(clientCookieName), firstClientId);
  assert.equal(rateLimitKeys.length, 2);
  assert.notEqual(rateLimitKeys[0], rateLimitKeys[1]);
  assert.ok(rateLimitKeys.every((key) => !key.includes(":ip:unknown")));
  assert.equal(createdFlows.length, 2);
});

test("Google OAuth start redirects only on an actual rate-limit rejection", async () => {
  setRateLimitStore({
    async increment() {
      throw new ApiError(429, "Too many requests.", "RATE_LIMITED");
    },
  });

  const limited = await googleRoute.GET(request());
  assert.equal(limited.status, 307);
  assert.equal(new URL(limited.headers.get("location")).searchParams.get("error"), "rate_limited");
  assert.equal(createdFlows.length, 0);

  setRateLimitStore({
    async increment() {
      throw new Error("rate-limit storage unavailable");
    },
  });

  await assert.rejects(googleRoute.GET(request()), /rate-limit storage unavailable/);
});
