import { beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

const ORIGIN = "http://localhost:3000";
const EMPLOYEE_A = "0123456789abcdef01234567";
const EMPLOYEE_B = "0123456789abcdef01234568";
const CREATED_AT = new Date("2026-01-01T00:00:00.000Z");

let listItems = [];
let createCalls = [];
let updateCalls = [];
let existingSalarySettings = { salaryFrequency: "monthly", currency: "USD" };

mock.module("@/lib/db/mongodb", {
  namedExports: { connectToDatabase: async () => {} },
});
mock.module("@/lib/auth/authorization", {
  namedExports: {
    requireOnboardedUser: async () => ({ _id: "company-1" }),
  },
});

const { EmployeeModel } = await import("@/lib/db/models/employee.model");
EmployeeModel.find = () => ({
  sort: () => ({
    skip: () => ({
      limit: () => ({
        lean: async () => listItems,
      }),
    }),
  }),
});
EmployeeModel.countDocuments = async () => listItems.length;
EmployeeModel.create = async (doc) => {
  createCalls.push(doc);
  return {
    _id: { toString: () => EMPLOYEE_A },
    ...doc,
    createdAt: CREATED_AT,
  };
};
EmployeeModel.findOneAndUpdate = (filter, update, options) => {
  updateCalls.push({ filter, update, options });
  const doc = {
    _id: EMPLOYEE_A,
    name: update.$set.name ?? "Existing Employee",
    email: "existing@example.com",
    walletAddress: "",
    salaryAmount: update.$set.salaryAmount ?? "100",
    salaryFrequency: update.$set.salaryFrequency ?? existingSalarySettings.salaryFrequency,
    currency: update.$set.currency ?? existingSalarySettings.currency,
    role: update.$set.role ?? "Engineer",
  };
  return {
    select: async () => doc,
  };
};

const { resetRateLimitStore, setRateLimitStore, memoryRateLimitStore } = await import(
  "@/lib/security/rate-limit"
);
const employeeRoute = await import("@/app/api/employees/route");
const employeeIdRoute = await import("@/app/api/employees/[id]/route");

beforeEach(() => {
  listItems = [];
  createCalls = [];
  updateCalls = [];
  existingSalarySettings = { salaryFrequency: "monthly", currency: "USD" };
  resetRateLimitStore();
  setRateLimitStore(memoryRateLimitStore);
});

function employeePayload(overrides = {}) {
  return {
    name: "Al",
    email: "al@example.com",
    salaryAmount: "100",
    role: "Engineer",
    ...overrides,
  };
}

function createRequest(body) {
  return new Request(`${ORIGIN}/api/employees`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: ORIGIN },
    body: JSON.stringify(body),
  });
}

function patchRequest(body) {
  return new Request(`${ORIGIN}/api/employees/${EMPLOYEE_A}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Origin: ORIGIN },
    body: JSON.stringify(body),
  });
}

const patchContext = { params: Promise.resolve({ id: EMPLOYEE_A }) };

test("employee list returns salary frequency and defaults legacy records to monthly USD", async () => {
  listItems = [
    {
      _id: { toString: () => EMPLOYEE_A },
      name: "Weekly Employee",
      email: "weekly@example.com",
      walletAddress: "",
      salaryAmount: "100",
      salaryFrequency: "weekly",
      currency: "USD",
      role: "Engineer",
      createdAt: CREATED_AT,
    },
    {
      _id: { toString: () => EMPLOYEE_B },
      name: "Legacy Employee",
      email: "legacy@example.com",
      walletAddress: "",
      salaryAmount: "200",
      role: "Designer",
      createdAt: CREATED_AT,
    },
  ];

  const response = await employeeRoute.GET(
    new Request(`${ORIGIN}/api/employees?limit=50`),
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.items.length, 2);
  assert.equal(body.items[0].salaryFrequency, "weekly");
  assert.equal(body.items[0].currency, "USD");
  assert.equal(body.items[1].salaryFrequency, "monthly");
  assert.equal(body.items[1].currency, "USD");
});

test("employee creation defaults salary frequency to monthly and currency to USD", async () => {
  const response = await employeeRoute.POST(createRequest(employeePayload()));
  assert.equal(response.status, 201);
  assert.equal(createCalls.length, 1);
  assert.equal(createCalls[0].salaryFrequency, "monthly");
  assert.equal(createCalls[0].currency, "USD");
  assert.equal(createCalls[0].companyId, "company-1");

  const body = await response.json();
  assert.equal(body.employee.salaryFrequency, "monthly");
  assert.equal(body.employee.currency, "USD");

  createCalls = [];
  const explicit = await employeeRoute.POST(
    createRequest(employeePayload({ salaryFrequency: "semimonthly" })),
  );
  assert.equal(explicit.status, 201);
  assert.equal(createCalls[0].salaryFrequency, "semimonthly");
  assert.equal(createCalls[0].currency, "USD");
});

test("employee create and patch reject non-USD currency and unsupported frequencies", async () => {
  const badCurrency = await employeeRoute.POST(
    createRequest(employeePayload({ currency: "EUR" })),
  );
  assert.equal(badCurrency.status, 400);
  assert.equal(createCalls.length, 0);

  const badFrequency = await employeeRoute.POST(
    createRequest(employeePayload({ salaryFrequency: "annual" })),
  );
  assert.equal(badFrequency.status, 400);
  assert.equal(createCalls.length, 0);

  const badPatchCurrency = await employeeIdRoute.PATCH(
    patchRequest({ currency: "EUR" }),
    patchContext,
  );
  assert.equal(badPatchCurrency.status, 400);
  assert.equal(updateCalls.length, 0);

  const badPatchFrequency = await employeeIdRoute.PATCH(
    patchRequest({ salaryFrequency: "annual" }),
    patchContext,
  );
  assert.equal(badPatchFrequency.status, 400);
  assert.equal(updateCalls.length, 0);
});

test("employee patch updates salary frequency without changing currency", async () => {
  const response = await employeeIdRoute.PATCH(
    patchRequest({ salaryFrequency: "biweekly" }),
    patchContext,
  );
  assert.equal(response.status, 200);
  assert.equal(updateCalls.length, 1);
  assert.deepEqual(updateCalls[0].update.$set, { salaryFrequency: "biweekly" });
  assert.equal(updateCalls[0].filter.companyId, "company-1");

  const body = await response.json();
  assert.equal(body.employee.salaryFrequency, "biweekly");
  assert.equal(body.employee.currency, "USD");
});

test("employee patch response defaults legacy salary settings to monthly USD", async () => {
  existingSalarySettings = { salaryFrequency: undefined, currency: undefined };

  const response = await employeeIdRoute.PATCH(
    patchRequest({ name: "Legacy Updated" }),
    patchContext,
  );
  assert.equal(response.status, 200);
  assert.deepEqual(updateCalls[0].update.$set, { name: "Legacy Updated" });

  const body = await response.json();
  assert.equal(body.employee.salaryFrequency, "monthly");
  assert.equal(body.employee.currency, "USD");
});
