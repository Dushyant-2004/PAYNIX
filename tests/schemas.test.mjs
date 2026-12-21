import { test } from "node:test";
import assert from "node:assert/strict";
import {
  employeeCreateSchema,
  employeePatchSchema,
  fhevmCommitmentConfirmationSchema,
  loginSchema,
  payrollActionSchema,
  payrollCreateV2Schema,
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
  assert.equal(created.currency, "USD");
  assert.equal(created.salaryFrequency, "monthly");

  for (const salaryFrequency of ["weekly", "biweekly", "semimonthly", "monthly"]) {
    const parsed = employeeCreateSchema.parse({
      name: "Al",
      email: "al@example.com",
      salaryAmount: "100",
      salaryFrequency,
      role: "Engineer",
    });
    assert.equal(parsed.salaryFrequency, salaryFrequency);
    assert.equal(parsed.currency, "USD");
  }

  assert.deepEqual(
    employeePatchSchema.parse({ salaryFrequency: "biweekly", currency: "USD" }),
    { salaryFrequency: "biweekly", currency: "USD" },
  );
  assert.equal(employeePatchSchema.safeParse({ salaryFrequency: "annual" }).success, false);
  assert.equal(employeePatchSchema.safeParse({ currency: "EUR" }).success, false);

  assert.equal(
    employeeCreateSchema.safeParse({
      name: "Al",
      email: "al@example.com",
      salaryAmount: "100",
      role: "Engineer",
      currency: "EUR",
    }).success,
    false,
  );
  assert.equal(
    employeeCreateSchema.safeParse({
      name: "Al",
      email: "al@example.com",
      salaryAmount: "100",
      role: "Engineer",
      salaryFrequency: "annual",
    }).success,
    false,
  );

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

const EMPLOYEE_A = "0123456789abcdef01234567";
const EMPLOYEE_B = "0123456789abcdef01234568";
const IDEMPOTENCY_KEY = "123e4567-e89b-42d3-a456-426614174000";

function validRegularPayroll(overrides = {}) {
  return {
    runType: "regular",
    employeeIds: [EMPLOYEE_A],
    frequency: "monthly",
    periodStart: "2026-12-01",
    periodEnd: "2026-12-31",
    payDate: "2027-01-01",
    ...overrides,
  };
}

test("payroll create V2 accepts an aligned regular monthly payroll and strips unknown fields", () => {
  const parsed = payrollCreateV2Schema.parse(
    validRegularPayroll({ status: "paid", totalAmount: "1", currency: "EUR" }),
  );
  assert.equal(parsed.runType, "regular");
  assert.equal("status" in parsed, false);
  assert.equal("totalAmount" in parsed, false);
  assert.equal("currency" in parsed, false);
});

test("payroll create V2 enforces calendar alignment, not only duration", () => {
  assert.equal(
    payrollCreateV2Schema.safeParse(
      validRegularPayroll({ periodEnd: "2026-12-30" }),
    ).success,
    false,
  );
  assert.equal(
    payrollCreateV2Schema.safeParse(
      validRegularPayroll({
        frequency: "weekly",
        periodStart: "2024-01-02",
        periodEnd: "2024-01-08",
        payDate: "2024-01-09",
      }),
    ).success,
    false,
  );
  assert.equal(
    payrollCreateV2Schema.safeParse(
      validRegularPayroll({
        frequency: "weekly",
        periodStart: "2024-01-01",
        periodEnd: "2024-01-07",
        payDate: "2024-01-08",
      }),
    ).success,
    true,
  );
  assert.equal(
    payrollCreateV2Schema.safeParse(
      validRegularPayroll({
        frequency: "biweekly",
        periodStart: "2024-01-08",
        periodEnd: "2024-01-21",
        payDate: "2024-01-22",
      }),
    ).success,
    false,
  );
});

test("payroll create V2 requires regular pay dates on or after period end", () => {
  assert.equal(
    payrollCreateV2Schema.safeParse(
      validRegularPayroll({ payDate: "2026-12-30" }),
    ).success,
    false,
  );
});

test("payroll create V2 rejects duplicate employees", () => {
  assert.equal(
    payrollCreateV2Schema.safeParse(
      validRegularPayroll({ employeeIds: [EMPLOYEE_A, EMPLOYEE_A] }),
    ).success,
    false,
  );
});

test("payroll action schema requires a valid action and a failure reason", () => {
  for (const action of ["approve", "process", "retry", "reopen"]) {
    assert.deepEqual(payrollActionSchema.parse({ action }), { action });
  }
  assert.deepEqual(
    payrollActionSchema.parse({ action: "fail", failureReason: "Batch rejected" }),
    { action: "fail", failureReason: "Batch rejected" },
  );
  assert.equal(payrollActionSchema.safeParse({ action: "fail" }).success, false);
  assert.equal(
    payrollActionSchema.safeParse({ action: "fail", failureReason: "  " }).success,
    false,
  );
  assert.equal(
    payrollActionSchema.safeParse({ action: "fail", failureReason: "no" }).success,
    false,
  );
  assert.equal(
    payrollActionSchema.safeParse({ action: "paid", failureReason: "Done" }).success,
    false,
  );
});

test("FHEVM commitment confirmation requires bounded chain metadata and normalizes hashes", () => {
  const parsed = fhevmCommitmentConfirmationSchema.parse({
    transactionHash: `0x${"A".repeat(64)}`,
    payrollVersion: 1,
    intentNonce: `0x${"B".repeat(64)}`,
    recipientMetadataHash: `0x${"C".repeat(64)}`,
    ignored: "not accepted",
  });
  assert.equal(parsed.transactionHash, `0x${"a".repeat(64)}`);
  assert.equal(parsed.intentNonce, `0x${"b".repeat(64)}`);
  assert.equal(parsed.recipientMetadataHash, `0x${"c".repeat(64)}`);
  assert.equal("ignored" in parsed, false);
  assert.equal(
    fhevmCommitmentConfirmationSchema.safeParse({
      transactionHash: "0x1234",
      payrollVersion: 0,
      intentNonce: `0x${"b".repeat(64)}`,
      recipientMetadataHash: `0x${"c".repeat(64)}`,
    }).success,
    false,
  );
});

test("off-cycle and correction payrolls require reason and idempotency key", () => {
  const offCycle = {
    runType: "off-cycle",
    employeeIds: [EMPLOYEE_A],
    frequency: "semimonthly",
    periodStart: "2026-12-01",
    periodEnd: "2026-12-15",
    payDate: "2026-12-10",
  };

  assert.equal(payrollCreateV2Schema.safeParse(offCycle).success, false);
  assert.equal(
    payrollCreateV2Schema.safeParse({
      ...offCycle,
      reason: "Bonus run",
      idempotencyKey: IDEMPOTENCY_KEY,
    }).success,
    true,
  );

  const correction = {
    runType: "correction",
    employeeIds: [EMPLOYEE_A],
    frequency: "monthly",
    periodStart: "2026-12-01",
    periodEnd: "2026-12-31",
    payDate: "2027-01-05",
    reason: "Missing allowance",
    idempotencyKey: IDEMPOTENCY_KEY,
  };
  assert.equal(payrollCreateV2Schema.safeParse(correction).success, false);
  assert.equal(
    payrollCreateV2Schema.safeParse({
      ...correction,
      correctsPayrollId: EMPLOYEE_B,
    }).success,
    true,
  );
  assert.equal(
    payrollCreateV2Schema.safeParse({
      ...validRegularPayroll({
        reason: "Not allowed for regular",
        idempotencyKey: IDEMPOTENCY_KEY,
      }),
      correctsPayrollId: EMPLOYEE_B,
    }).success,
    false,
  );
});
