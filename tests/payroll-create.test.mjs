import { beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

const ORIGIN = "http://localhost:3000";
const EMPLOYEE_A = "0123456789abcdef01234567";
const EMPLOYEE_B = "0123456789abcdef01234568";
let employees = [];
let createCalls = [];

mock.module("@/lib/db/mongodb", {
  namedExports: { connectToDatabase: async () => {} },
});
mock.module("@/lib/auth/authorization", {
  namedExports: {
    requireOnboardedUser: async () => ({ _id: "company-1" }),
  },
});

const { EmployeeModel } = await import("@/lib/db/models/employee.model");
const { PayrollModel } = await import("@/lib/db/models/payroll.model");

EmployeeModel.find = () => ({
  select: async () => employees,
});
PayrollModel.create = async (doc) => {
  createCalls.push(doc);
  return {
    _id: { toString: () => "payroll-1" },
    ...doc,
  };
};

const { resetRateLimitStore, setRateLimitStore, memoryRateLimitStore } = await import(
  "@/lib/security/rate-limit"
);
const payrollRoute = await import("@/app/api/payroll/route");

beforeEach(() => {
  employees = [];
  createCalls = [];
  resetRateLimitStore();
  setRateLimitStore(memoryRateLimitStore);
});

function createRequest(body) {
  return new Request(`${ORIGIN}/api/payroll`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: ORIGIN },
    body: JSON.stringify(body),
  });
}

test("payroll creation rejects a summed total outside the supported range", async () => {
  employees = [
    { _id: EMPLOYEE_A, salaryAmount: "99999999999999.99999999" },
    { _id: EMPLOYEE_B, salaryAmount: "0.00000001" },
  ];

  const response = await payrollRoute.POST(
    createRequest({ employeeIds: [EMPLOYEE_A, EMPLOYEE_B] }),
  );

  assert.equal(response.status, 400);
  assert.equal((await response.json()).error.code, "PAYROLL_TOTAL_OUT_OF_RANGE");
  assert.equal(createCalls.length, 0);
});

test("payroll creation rejects malformed monetary strings before conversion", async () => {
  employees = [{ _id: EMPLOYEE_A, salaryAmount: "1e3" }];

  const response = await payrollRoute.POST(
    createRequest({ employeeIds: [EMPLOYEE_A] }),
  );

  assert.equal(response.status, 400);
  assert.equal((await response.json()).error.code, "INVALID_SALARY_AMOUNT");
  assert.equal(createCalls.length, 0);
});

test("payroll creation still sums decimal strings exactly into a draft", async () => {
  employees = [
    { _id: EMPLOYEE_A, salaryAmount: "0.1" },
    { _id: EMPLOYEE_B, salaryAmount: "0.2" },
  ];

  const response = await payrollRoute.POST(
    createRequest({ employeeIds: [EMPLOYEE_A, EMPLOYEE_B] }),
  );

  assert.equal(response.status, 201);
  assert.equal(createCalls.length, 1);
  assert.equal(createCalls[0].totalAmount, "0.3");
  assert.equal(createCalls[0].status, "draft");
  assert.equal(
    (await response.json()).notice,
    "This creates a payroll record only; no payment was executed.",
  );
});
