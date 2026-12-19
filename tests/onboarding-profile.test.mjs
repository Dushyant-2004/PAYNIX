import { test } from "node:test";
import assert from "node:assert/strict";

const { getLandingProfile } = await import("@/lib/auth/onboarding");

test("landing profile shows only after wallet and welcome steps are complete", () => {
  const completedAt = new Date();
  assert.deepEqual(
    getLandingProfile({
      name: "Dushyant",
      walletVerified: true,
      onboardingCompletedAt: completedAt,
    }),
    { name: "Dushyant" },
  );
  assert.equal(
    getLandingProfile({ name: "Dushyant", walletVerified: false, onboardingCompletedAt: null }),
    null,
  );
  assert.equal(
    getLandingProfile({ name: "Dushyant", walletVerified: true, onboardingCompletedAt: null }),
    null,
  );
  assert.equal(getLandingProfile(null), null);
});
