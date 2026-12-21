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

test("employee model defaults salary settings to monthly USD and rejects unsupported values", () => {
  const valid = new EmployeeModel({
    companyId: new mongoose.Types.ObjectId(),
    name: "Al",
    email: "al@example.com",
    salaryAmount: "100",
    role: "Engineer",
  });
  assert.equal(valid.salaryFrequency, "monthly");
  assert.equal(valid.currency, "USD");
  assert.equal(valid.validateSync(), undefined);

  const invalid = new EmployeeModel({
    companyId: new mongoose.Types.ObjectId(),
    name: "Al",
    email: "al@example.com",
    salaryAmount: "100",
    salaryFrequency: "annual",
    currency: "EUR",
    role: "Engineer",
  });
  const validationError = invalid.validateSync();
  assert.ok(validationError);
  assert.ok(validationError.errors.salaryFrequency);
  assert.ok(validationError.errors.currency);
});

test("payroll execution schema is explicitly simulated", () => {
  const modeEnum = PayrollModel.schema.path("execution.mode").enumValues;
  assert.deepEqual(modeEnum, ["simulated"]);
  assert.equal(
    PayrollModel.schema.path("execution.fundsMoved").options.default,
    false,
  );
});

test("payroll FHEVM commitment schema permits only verified BNB Testnet metadata", () => {
  const payroll = new PayrollModel({
    companyId: new mongoose.Types.ObjectId(),
    employeeIds: [new mongoose.Types.ObjectId()],
    totalAmount: "100",
    status: "draft",
    reference: "payroll-with-commitment",
    fhevmCommitments: [
      {
        chainId: 97,
        contractAddress: "0x0000000000000000000000000000000000000001",
        commitmentId: `0x${"a".repeat(64)}`,
        payrollId: `0x${"b".repeat(64)}`,
        payrollVersion: 1,
        recipientMetadataHash: `0x${"c".repeat(64)}`,
        intentNonce: `0x${"d".repeat(64)}`,
        transactionHash: `0x${"e".repeat(64)}`,
        blockNumber: 1,
        employerAddress: "0x0000000000000000000000000000000000000002",
        employeeAddresses: ["0x0000000000000000000000000000000000000003"],
        confirmedAt: new Date(),
      },
    ],
  });
  assert.equal(payroll.validateSync(), undefined);

  payroll.fhevmCommitments[0].chainId = 56;
  assert.ok(payroll.validateSync()?.errors["fhevmCommitments.0.chainId"]);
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

test("payroll update operations enable Mongoose validators", () => {
  const pres = PayrollModel.schema.s.hooks._pres;
  for (const operation of ["findOneAndUpdate", "updateOne", "updateMany"]) {
    const hooks = pres.get(operation);
    assert.ok(hooks?.length, `missing ${operation} middleware`);

    let runValidatorsEnabled = false;
    for (const { fn } of hooks) {
      let appliedOptions;
      try {
        fn.call({
          setOptions(options) {
            appliedOptions = options;
          },
        });
      } catch {
        // Built-in middleware may expect a real Query instance; skip only for this introspection.
      }
      if (appliedOptions?.runValidators === true) runValidatorsEnabled = true;
    }
    assert.equal(runValidatorsEnabled, true, operation);
  }
});
