import { test } from "node:test";
import assert from "node:assert/strict";
import { GoogleOAuthFlowModel, consumeGoogleOAuthFlow } from "@/lib/db/models/google-oauth-flow.model";

test("Google OAuth callback flow is consumed atomically and cannot be reused", async () => {
  let active = true;
  const original = GoogleOAuthFlowModel.findOneAndUpdate;
  GoogleOAuthFlowModel.findOneAndUpdate = async (filter, update, options) => {
    assert.equal(options.returnDocument, "after");
    if (!active) return null;
    if (filter.stateHash !== "state-hash" || filter.nonceHash !== "nonce-hash") return null;
    active = false;
    return { ...filter, ...update.$set };
  };

  try {
    const first = await consumeGoogleOAuthFlow("state-hash", "nonce-hash");
    const second = await consumeGoogleOAuthFlow("state-hash", "nonce-hash");
    assert.ok(first);
    assert.equal(second, null);
  } finally {
    GoogleOAuthFlowModel.findOneAndUpdate = original;
  }
});

test("Google OAuth callback flow rejects mismatched state or nonce hashes", async () => {
  const original = GoogleOAuthFlowModel.findOneAndUpdate;
  GoogleOAuthFlowModel.findOneAndUpdate = async (filter) =>
    filter.stateHash === "expected-state" && filter.nonceHash === "expected-nonce"
      ? { _id: "flow" }
      : null;

  try {
    assert.ok(await consumeGoogleOAuthFlow("expected-state", "expected-nonce"));
    assert.equal(await consumeGoogleOAuthFlow("wrong-state", "expected-nonce"), null);
    assert.equal(await consumeGoogleOAuthFlow("expected-state", "wrong-nonce"), null);
  } finally {
    GoogleOAuthFlowModel.findOneAndUpdate = original;
  }
});
