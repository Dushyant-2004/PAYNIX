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
});
