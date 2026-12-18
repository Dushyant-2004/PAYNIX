import { test } from "node:test";
import assert from "node:assert/strict";
import {
  employeeCreateSchema,
  employeePatchSchema,
  loginSchema,
  walletNonceSchema,
} from "@/lib/validation/schemas";

const VALID_ADDRESS = "0x52908400098527886E0F7030069857D2E4169EE7";

test("employee PATCH schema does not apply create defaults to omitted fields", () => {
  const nameOnly = employeePatchSchema.parse({ name: "Al" });
  assert.deepEqual(Object.keys(nameOnly), ["name"]);
  assert.equal("walletAddress" in nameOnly, false);

  assert.deepEqual(employeePatchSchema.parse({}), {});
});

test("employee PATCH schema preserves an existing wallet unless explicitly updated", () => {
  const update = employeePatchSchema.parse({ walletAddress: VALID_ADDRESS });
  assert.deepEqual(update, { walletAddress: VALID_ADDRESS });

  const cleared = employeePatchSchema.parse({ walletAddress: "" });
  assert.deepEqual(cleared, { walletAddress: "" });

  for (const invalid of ["0x1234", "not-an-address", "0x" + "g".repeat(40)]) {
    assert.equal(employeePatchSchema.safeParse({ walletAddress: invalid }).success, false);
  }
});

test("employee create schema defaults walletAddress to empty and validates EVM addresses", () => {
  const created = employeeCreateSchema.parse({
    name: "Al",
    email: "AL@Example.com",
    salaryAmount: "100",
    role: "Engineer",
  });
  assert.equal(created.walletAddress, "");
  assert.equal(created.email, "al@example.com");

  assert.equal(
    employeeCreateSchema.safeParse({
      name: "Al",
      email: "al@example.com",
      walletAddress: "bad",
      salaryAmount: "100",
      role: "Engineer",
    }).success,
    false,
  );
});

test("login and wallet schemas normalize and validate input", () => {
  assert.equal(loginSchema.safeParse({ email: "User@Example.com", password: "secret" }).success, true);
  assert.equal(walletNonceSchema.safeParse({ address: "0x123", chainId: 97 }).success, false);
  assert.equal(
    walletNonceSchema.safeParse({ address: VALID_ADDRESS, chainId: 97 }).success,
    true,
  );
});
