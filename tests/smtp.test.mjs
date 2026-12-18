import { test, mock } from "node:test";
import assert from "node:assert/strict";

mock.module("@/lib/validation/env", {
  namedExports: { getEnvironment: () => ({ SMTP_HOST: undefined }) },
});

const { sendOtpEmail } = await import("@/lib/mail/smtp");

test("OTP delivery does not log codes when SMTP is unavailable", async (t) => {
  const info = t.mock.method(console, "info");

  await assert.rejects(
    sendOtpEmail("test@example.com", "123456"),
    (error) => error.status === 503 && error.code === "SMTP_NOT_CONFIGURED",
  );
  assert.equal(info.mock.callCount(), 0);
});
