import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PAYROLL_ACTIONS,
  PAYROLL_TRANSITIONS,
  canTransitionPayroll,
  getPayrollApprovalIssue,
} from "@/lib/payroll/workflow";

test("payroll workflow defines the intended status transitions", () => {
  assert.deepEqual(PAYROLL_ACTIONS, [
    "approve",
    "process",
    "fail",
    "retry",
    "reopen",
  ]);
  assert.deepEqual(PAYROLL_TRANSITIONS.approve, {
    from: "draft",
    to: "approved",
  });
  assert.deepEqual(PAYROLL_TRANSITIONS.process, {
    from: "approved",
    to: "processing",
  });
  assert.deepEqual(PAYROLL_TRANSITIONS.fail, {
    from: "processing",
    to: "failed",
  });
  assert.deepEqual(PAYROLL_TRANSITIONS.retry, {
    from: "failed",
    to: "approved",
  });
  assert.deepEqual(PAYROLL_TRANSITIONS.reopen, {
    from: "approved",
    to: "draft",
  });

  assert.equal(canTransitionPayroll("draft", "approve"), true);
  assert.equal(canTransitionPayroll("approved", "approve"), false);
  assert.equal(canTransitionPayroll("processing", "fail"), true);
  assert.equal(canTransitionPayroll("failed", "retry"), true);
  assert.equal(canTransitionPayroll("approved", "reopen"), true);
  assert.equal(canTransitionPayroll("paid", "reopen"), false);
  assert.equal(canTransitionPayroll("needs-review", "approve"), false);
});

test("payroll approval validation rejects empty, zero, malformed, and non-USD records", () => {
  assert.equal(
    getPayrollApprovalIssue({
      employeeIds: ["employee-1"],
      totalAmount: "100.25",
      currency: "USD",
      items: [{ walletAddress: "0x52908400098527886e0f7030069857d2e4169ee7" }],
      fhevmCommitments: [
        {
          chainId: 97,
          contractAddress: "0x0000000000000000000000000000000000000001",
          employeeAddresses: ["0x52908400098527886e0f7030069857d2e4169ee7"],
          confirmedAt: new Date(),
        },
      ],
    }),
    null,
  );
  assert.match(
    getPayrollApprovalIssue({ employeeIds: [], totalAmount: "100" }),
    /at least one employee/,
  );
  assert.match(
    getPayrollApprovalIssue({ employeeIds: ["employee-1"], totalAmount: "0" }),
    /greater than zero/,
  );
  assert.match(
    getPayrollApprovalIssue({ employeeIds: ["employee-1"], totalAmount: "1e3" }),
    /invalid/,
  );
  assert.match(
    getPayrollApprovalIssue({
      employeeIds: ["employee-1"],
      totalAmount: "100",
      currency: "EUR",
    }),
    /USD/,
  );
  assert.match(
    getPayrollApprovalIssue({
      employeeIds: ["employee-1"],
      totalAmount: "100",
      currency: "USD",
      items: [{ walletAddress: "0x52908400098527886e0f7030069857d2e4169ee7" }],
    }),
    /on-chain encrypted payroll commitment/,
  );
  assert.match(
    getPayrollApprovalIssue({
      employeeIds: ["employee-1"],
      totalAmount: "100",
      currency: "USD",
      items: [{ walletAddress: "0x52908400098527886e0f7030069857d2e4169ee7" }],
      fhevmCommitments: [
        {
          chainId: 97,
          contractAddress: "0x0000000000000000000000000000000000000001",
          employeeAddresses: ["0x8617e340b3d01fa5f11f306f4090fd50e238070d"],
          confirmedAt: new Date(),
        },
      ],
    }),
    /recipients do not match/,
  );
});
