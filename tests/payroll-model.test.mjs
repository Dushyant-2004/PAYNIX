import { test } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { EmployeeModel } from "@/lib/db/models/employee.model";
import { PayrollModel } from "@/lib/db/models/payroll.model";

test("payroll status enum uses workflow statuses and a legacy quarantine state", () => {
  const values = PayrollModel.schema.path("status").enumValues;
  for (const status of ["draft", "approved", "processing", "paid", "failed", "needs-review"]) {
    assert.equal(values.includes(status), true, `missing ${status}`);
  }
  assert.equal(values.includes("pending"), false);
  assert.equal(values.includes("completed"), false);
});

test("payroll model defines partial unique indexes for runKey and idempotencyKey", () => {
  const indexes = PayrollModel.schema.indexes();

  const idempotency = indexes.find(
    ([fields]) => fields.companyId === 1 && fields.idempotencyKey === 1,
  );
  assert.ok(idempotency, "idempotency index missing");
  assert.equal(idempotency[1].unique, true);
  assert.deepEqual(idempotency[1].partialFilterExpression, {
    idempotencyKey: { $type: "string" },
  });
  assert.notEqual(idempotency[1].sparse, true);

  const runKey = indexes.find(([fields]) => fields.companyId === 1 && fields.runKey === 1);
  assert.ok(runKey, "runKey index missing");
  assert.equal(runKey[1].unique, true);
  assert.deepEqual(runKey[1].partialFilterExpression, {
    runKey: { $type: "string" },
  });

  const periodKey = indexes.find(
    ([fields]) => fields.companyId === 1 && fields.periodKey === 1,
  );
  assert.ok(periodKey, "periodKey lookup index missing");
  assert.notEqual(periodKey[1].unique, true);

  const summary = indexes.find(
    ([fields]) =>
      fields.companyId === 1 && fields.status === 1 && fields.paidAt === -1,
  );
  assert.ok(summary, "summary index missing");
});

test("employee model supports salary frequency and the USD-only currency allowlist", () => {
  const frequencies = EmployeeModel.schema.path("salaryFrequency").enumValues;
  assert.deepEqual(frequencies, ["weekly", "biweekly", "semimonthly", "monthly"]);
  assert.equal(EmployeeModel.schema.path("salaryFrequency").options.default, "monthly");

  const currencies = EmployeeModel.schema.path("currency").enumValues;
  assert.deepEqual(currencies, ["USD"]);
  assert.equal(EmployeeModel.schema.path("currency").options.default, "USD");
});

test("payroll execution schema is explicitly simulated", () => {
  const modeEnum = PayrollModel.schema.path("execution.mode").enumValues;
  assert.deepEqual(modeEnum, ["simulated"]);
  assert.equal(
    PayrollModel.schema.path("execution.fundsMoved").options.default,
    false,
  );
});

function payrollWithExecution(fundsMoved) {
  return new PayrollModel({
    companyId: new mongoose.Types.ObjectId(),
    employeeIds: [],
    totalAmount: "100",
    status: "draft",
    reference: "payroll-reference",
    execution: {
      mode: "simulated",
      fundsMoved,
      reference: "SIM-1",
      recordedAt: new Date(),
    },
  });
}

test("payroll execution rejects fundsMoved true at document validation", () => {
  const valid = payrollWithExecution(false);
  assert.equal(valid.validateSync(), undefined);

  const invalid = payrollWithExecution(true);
  const validationError = invalid.validateSync();
  assert.ok(validationError, "fundsMoved: true must fail validation");
  assert.ok(
    validationError.errors["execution.fundsMoved"],
    "validation error should reference execution.fundsMoved",
  );
});
