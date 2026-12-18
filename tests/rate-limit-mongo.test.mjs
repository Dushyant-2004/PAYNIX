import { beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

const calls = [];

mock.module("@/lib/db/mongodb", {
  namedExports: { connectToDatabase: async () => {} },
});
mock.module("@/lib/db/models/rate-limit.model", {
  namedExports: {
    RateLimitModel: {
      findOneAndUpdate(filter, update, options) {
        calls.push({ filter, update, options });
        return { lean: async () => ({ count: 1 }) };
      },
    },
  },
});

const { enforceRateLimit, resetRateLimitStore } = await import("@/lib/security/rate-limit");

beforeEach(() => {
  calls.length = 0;
  resetRateLimitStore();
  delete process.env.TRUSTED_PROXY_HOPS;
});

test("MongoDB rate-limit increments explicitly enable Mongoose update pipelines", async () => {
  await enforceRateLimit(new Request("http://localhost:3000/api/auth/google"), "google-start");

  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].filter, { _id: "google-start:ip:unknown" });
  assert.ok(Array.isArray(calls[0].update));
  assert.equal(calls[0].options.updatePipeline, true);
  assert.equal(calls[0].options.upsert, true);
  assert.equal(calls[0].options.returnDocument, "after");
  assert.equal("new" in calls[0].options, false);
});
