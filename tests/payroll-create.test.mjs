import { beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

const ORIGIN = "http://localhost:3000";
const COMPANY_ID = "company-1";
const EMPLOYEE_A = "0123456789abcdef01234567";
const EMPLOYEE_B = "0123456789abcdef01234568";
const ORIGINAL_PAYROLL_ID = "fedcba9876543210fedcba98";
const CREATED_PAYROLL_ID = "abcdefabcdefabcdefabcdef";
const IDEMPOTENCY_KEY = "123e4567-e89b-42d3-a456-426614174000";
const WALLET_A = "0x52908400098527886E0F7030069857D2E4169EE7";
const WALLET_B = "0x8617E340B3D01FA5F11F306F4090FD50E238070D";

let employees = [];
let payrolls = [];
let createCalls = [];
let createError = null;
let employeeQueries = [];
let payrollQueries = [];

mock.module("@/lib/db/mongodb", {
  namedExports: { connectToDatabase: async () => {} },
});
mock.module("@/lib/auth/authorization", {
  namedExports: {
    requireOnboardedUser: async () => ({ _id: COMPANY_ID }),
  },
});

const { EmployeeModel } = await import("@/lib/db/models/employee.model");
const { PayrollModel } = await import("@/lib/db/models/payroll.model");

function matchesFilter(doc, filter) {
  return Object.entries(filter).every(([key, expected]) => {
    const actual = doc[key];
    if (expected && typeof expected === "object" && Array.isArray(expected.$in)) {
      const actualId = actual?.toString?.() ?? String(actual);
      return expected.$in.includes(actualId);
    }
    const actualValue = actual?.toString?.() ?? String(actual);
    const expectedValue = expected?.toString?.() ?? String(expected);
    return actualValue === expectedValue;
  });
}

function findPayroll(filter) {
  return payrolls.find((payroll) => matchesFilter(payroll, filter)) ?? null;
}

EmployeeModel.find = (filter) => {
  employeeQueries.push(filter);
  return {
    select: async (fields) => {
      employeeQueries.push({ fields });
      return employees.filter((employee) => matchesFilter(employee, filter));
    },
  };
};

PayrollModel.findOne = (filter) => {
  payrollQueries.push(filter);
  const result = findPayroll(filter);
  return {
    select: () => ({ lean: async () => result }),
    lean: async () => result,
  };
};

PayrollModel.find = (filter) => {
  const results = payrolls.filter((payroll) => matchesFilter(payroll, filter));
  return {
    sort: () => ({
      skip: () => ({
        limit: () => ({
          lean: async () => results,
        }),
      }),
    }),
  };
};

PayrollModel.countDocuments = async (filter) =>
  payrolls.filter((payroll) => matchesFilter(payroll, filter)).length;

PayrollModel.create = async (doc) => {
  createCalls.push(doc);
  if (createError) {
    const error = createError;
    createError = null;
    throw error;
  }
  const record = {
    _id: { toString: () => CREATED_PAYROLL_ID },
    createdAt: new Date("2026-01-02T00:00:00.000Z"),
    ...doc,
  };
  payrolls.push(record);
  return record;
};

const { resetRateLimitStore, setRateLimitStore, memoryRateLimitStore } = await import(
  "@/lib/security/rate-limit"
);
const payrollRoute = await import("@/app/api/payroll/route");
const payrollIdRoute = await import("@/app/api/payroll/[id]/route");

beforeEach(() => {
  employees = [];
  payrolls = [];
  createCalls = [];
  createError = null;
  employeeQueries = [];
  payrollQueries = [];
  resetRateLimitStore();
  setRateLimitStore(memoryRateLimitStore);
});

function employee(overrides = {}) {
  return {
    _id: EMPLOYEE_A,
    companyId: COMPANY_ID,
    name: "Alice Example",
    email: "alice@example.com",
    walletAddress: WALLET_A,
    salaryAmount: "100.25",
    salaryFrequency: "monthly",
    currency: "USD",
    role: "Engineer",
    ...overrides,
  };
}

function validPayload(overrides = {}) {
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

function createRequest(body) {
  return new Request(`${ORIGIN}/api/payroll`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: ORIGIN },
    body: JSON.stringify(body),
  });
}

test("payroll creation sums decimal salaries exactly and stores immutable draft snapshots", async () => {
  employees = [
    employee({ _id: EMPLOYEE_A, salaryAmount: "0.1", walletAddress: WALLET_A }),
    {
      _id: EMPLOYEE_B,
      companyId: COMPANY_ID,
      name: "Bob Legacy",
      email: "bob@example.com",
      walletAddress: WALLET_B,
      salaryAmount: "0.2",
      role: "Designer",
    },
  ];
  const originalEmployees = structuredClone(employees);

  const response = await payrollRoute.POST(
    createRequest(validPayload({ employeeIds: [EMPLOYEE_A, EMPLOYEE_B] })),
  );

  assert.equal(response.status, 201);
  assert.equal(createCalls.length, 1);
  const created = createCalls[0];
  assert.equal(created.companyId, COMPANY_ID);
  assert.deepEqual(created.employeeIds, [EMPLOYEE_A, EMPLOYEE_B]);
  assert.equal(created.totalAmount, "0.3");
  assert.equal(created.currency, "USD");
  assert.equal(created.status, "draft");
  assert.equal(created.runType, "regular");
  assert.equal(created.frequency, "monthly");
  assert.equal(created.periodStart, "2026-12-01");
  assert.equal(created.periodEnd, "2026-12-31");
  assert.equal(created.payDate, "2027-01-01");
  assert.equal(created.periodKey, "monthly:2026-12-01:2026-12-31");
  assert.match(created.runKey, /^[a-f0-9]{64}$/);
  assert.match(created.requestHash, /^[a-f0-9]{64}$/);
  assert.equal(created.statusHistory.length, 1);
  assert.equal(created.statusHistory[0].status, "draft");
  assert.equal(created.statusHistory[0].action, "created");
  assert.deepEqual(created.items, [
    {
      employeeId: EMPLOYEE_A,
      name: "Alice Example",
      email: "alice@example.com",
      walletAddress: WALLET_A,
      role: "Engineer",
      salaryFrequency: "monthly",
      amount: "0.1",
      currency: "USD",
    },
    {
      employeeId: EMPLOYEE_B,
      name: "Bob Legacy",
      email: "bob@example.com",
      walletAddress: WALLET_B,
      role: "Designer",
      salaryFrequency: "monthly",
      amount: "0.2",
      currency: "USD",
    },
  ]);
  assert.deepEqual(employees, originalEmployees);
  assert.equal(employeeQueries[0].companyId, COMPANY_ID);
  assert.deepEqual(employeeQueries[0]._id, {
    $in: [EMPLOYEE_A, EMPLOYEE_B],
  });

  const body = await response.json();
  assert.equal(body.notice, "This creates a payroll draft only; no payment was executed.");
  assert.equal(body.payroll.id, CREATED_PAYROLL_ID);
  assert.equal(body.payroll.totalAmount, "0.3");
  assert.equal(body.payroll.periodStart, "2026-12-01");
  assert.equal(body.payroll.periodEnd, "2026-12-31");
  assert.equal(body.payroll.payDate, "2027-01-01");
  assert.equal(body.payroll.currency, "USD");
  assert.equal(body.payroll.items.length, 2);
});

test("payroll creation rejects a summed total outside the supported range", async () => {
  employees = [
    employee({ _id: EMPLOYEE_A, salaryAmount: "99999999999999.99999999" }),
    employee({ _id: EMPLOYEE_B, salaryAmount: "0.00000001" }),
  ];

  const response = await payrollRoute.POST(
    createRequest(validPayload({ employeeIds: [EMPLOYEE_A, EMPLOYEE_B] })),
  );

  assert.equal(response.status, 400);
  assert.equal((await response.json()).error.code, "PAYROLL_TOTAL_OUT_OF_RANGE");
  assert.equal(createCalls.length, 0);
});

test("payroll creation rejects malformed monetary strings before conversion", async () => {
  employees = [employee({ salaryAmount: "1e3" })];

  const response = await payrollRoute.POST(createRequest(validPayload()));

  assert.equal(response.status, 400);
  assert.equal((await response.json()).error.code, "INVALID_SALARY_AMOUNT");
  assert.equal(createCalls.length, 0);
});

test("payroll creation rejects salary frequency mismatches and non-USD employees", async () => {
  employees = [
    employee({ salaryAmount: "1000", salaryFrequency: "monthly" }),
  ];

  const mismatch = await payrollRoute.POST(
    createRequest(
      validPayload({
        frequency: "weekly",
        periodStart: "2024-01-01",
        periodEnd: "2024-01-07",
        payDate: "2024-01-08",
      }),
    ),
  );
  assert.equal(mismatch.status, 400);
  assert.equal((await mismatch.json()).error.code, "SALARY_FREQUENCY_MISMATCH");
  assert.equal(createCalls.length, 0);

  employees = [employee({ currency: "EUR" })];
  const badCurrency = await payrollRoute.POST(createRequest(validPayload()));
  assert.equal(badCurrency.status, 400);
  assert.equal((await badCurrency.json()).error.code, "UNSUPPORTED_CURRENCY");
  assert.equal(createCalls.length, 0);
});

test("off-cycle payrolls require a reason and idempotency key before saving a draft", async () => {
  employees = [employee()];

  const invalidReason = await payrollRoute.POST(
    createRequest(
      validPayload({
        runType: "off-cycle",
        payDate: "2026-12-15",
        idempotencyKey: IDEMPOTENCY_KEY,
      }),
    ),
  );
  assert.equal(invalidReason.status, 400);
  assert.equal(createCalls.length, 0);

  const invalidKey = await payrollRoute.POST(
    createRequest(
      validPayload({
        runType: "off-cycle",
        payDate: "2026-12-15",
        reason: "Retention bonus",
      }),
    ),
  );
  assert.equal(invalidKey.status, 400);
  assert.equal(createCalls.length, 0);

  const valid = await payrollRoute.POST(
    createRequest(
      validPayload({
        runType: "off-cycle",
        payDate: "2026-12-15",
        reason: "Retention bonus",
        idempotencyKey: IDEMPOTENCY_KEY,
      }),
    ),
  );
  assert.equal(valid.status, 201);
  assert.equal(createCalls.length, 1);
  assert.equal(createCalls[0].runType, "off-cycle");
  assert.equal(createCalls[0].reason, "Retention bonus");
  assert.equal(createCalls[0].idempotencyKey, IDEMPOTENCY_KEY);
  assert.equal(createCalls[0].status, "draft");
});

test("idempotency key replays the same request and rejects different payloads", async () => {
  employees = [employee()];
  const payload = validPayload({ idempotencyKey: IDEMPOTENCY_KEY });

  const first = await payrollRoute.POST(createRequest(payload));
  assert.equal(first.status, 201);
  assert.equal(createCalls.length, 1);

  const replay = await payrollRoute.POST(createRequest(payload));
  assert.equal(replay.status, 200);
  assert.equal(createCalls.length, 1);
  const replayBody = await replay.json();
  assert.equal(replayBody.replayed, true);
  assert.equal(replayBody.payroll.id, CREATED_PAYROLL_ID);

  const conflict = await payrollRoute.POST(
    createRequest({ ...payload, payDate: "2027-01-02" }),
  );
  assert.equal(conflict.status, 409);
  assert.equal((await conflict.json()).error.code, "IDEMPOTENCY_CONFLICT");
  assert.equal(createCalls.length, 1);
});

test("duplicate run protection rejects a matching payroll for the same company", async () => {
  employees = [employee()];
  const payload = validPayload();

  const first = await payrollRoute.POST(createRequest(payload));
  assert.equal(first.status, 201);
  assert.equal(createCalls.length, 1);

  const duplicate = await payrollRoute.POST(createRequest(payload));
  assert.equal(duplicate.status, 409);
  assert.equal((await duplicate.json()).error.code, "DUPLICATE_PAYROLL");
  assert.equal(createCalls.length, 1);
});

test("correction payrolls require a reason and a company-owned original payroll", async () => {
  employees = [employee()];
  const original = {
    _id: { toString: () => ORIGINAL_PAYROLL_ID },
    companyId: COMPANY_ID,
    employeeIds: [EMPLOYEE_A],
    totalAmount: "100.25",
    status: "draft",
    reference: "original-reference",
  };
  const originalSnapshot = {
    companyId: original.companyId,
    employeeIds: original.employeeIds,
    totalAmount: original.totalAmount,
    status: original.status,
    reference: original.reference,
  };
  payrolls = [original];

  const missingReason = await payrollRoute.POST(
    createRequest(
      validPayload({
        runType: "correction",
        correctsPayrollId: ORIGINAL_PAYROLL_ID,
        idempotencyKey: IDEMPOTENCY_KEY,
      }),
    ),
  );
  assert.equal(missingReason.status, 400);
  assert.equal(createCalls.length, 0);

  const valid = await payrollRoute.POST(
    createRequest(
      validPayload({
        runType: "correction",
        reason: "Missing allowance",
        correctsPayrollId: ORIGINAL_PAYROLL_ID,
        idempotencyKey: IDEMPOTENCY_KEY,
      }),
    ),
  );
  assert.equal(valid.status, 201);
  assert.equal(createCalls.length, 1);
  assert.equal(createCalls[0].runType, "correction");
  assert.equal(createCalls[0].reason, "Missing allowance");
  assert.equal(createCalls[0].correctsPayrollId, ORIGINAL_PAYROLL_ID);
  assert.equal(createCalls[0].status, "draft");
  assert.deepEqual(
    {
      companyId: payrolls[0].companyId,
      employeeIds: payrolls[0].employeeIds,
      totalAmount: payrolls[0].totalAmount,
      status: payrolls[0].status,
      reference: payrolls[0].reference,
    },
    originalSnapshot,
  );
  assert.ok(
    payrollQueries.some(
      (filter) =>
        String(filter._id) === ORIGINAL_PAYROLL_ID && filter.companyId === COMPANY_ID,
    ),
  );

  payrolls = [{ ...original, companyId: "company-2" }];
  const foreignPayrollKey = "123e4567-e89b-42d3-a456-426614174001";
  const crossCompany = await payrollRoute.POST(
    createRequest(
      validPayload({
        runType: "correction",
        reason: "Missing allowance",
        correctsPayrollId: ORIGINAL_PAYROLL_ID,
        idempotencyKey: foreignPayrollKey,
      }),
    ),
  );
  assert.equal(crossCompany.status, 400);
  assert.equal(
    (await crossCompany.json()).error.code,
    "INVALID_CORRECTION_PAYROLL",
  );
  assert.equal(createCalls.length, 1);
});

test("payroll list and detail return scoped draft review fields", async () => {
  employees = [employee()];
  const created = await payrollRoute.POST(createRequest(validPayload()));
  assert.equal(created.status, 201);

  const listResponse = await payrollRoute.GET(
    new Request(`${ORIGIN}/api/payroll?limit=50`),
  );
  assert.equal(listResponse.status, 200);
  const listBody = await listResponse.json();
  assert.equal(listBody.items.length, 1);
  assert.equal(listBody.items[0].runType, "regular");
  assert.equal(listBody.items[0].frequency, "monthly");
  assert.equal(listBody.items[0].periodStart, "2026-12-01");
  assert.equal(listBody.items[0].periodEnd, "2026-12-31");
  assert.equal(listBody.items[0].payDate, "2027-01-01");
  assert.equal(listBody.items[0].currency, "USD");

  const detailResponse = await payrollIdRoute.GET(
    new Request(`${ORIGIN}/api/payroll/${CREATED_PAYROLL_ID}`),
    { params: Promise.resolve({ id: CREATED_PAYROLL_ID }) },
  );
  assert.equal(detailResponse.status, 200);
  const detailBody = await detailResponse.json();
  assert.equal(detailBody.payroll.id, CREATED_PAYROLL_ID);
  assert.equal(detailBody.payroll.totalAmount, "100.25");
  assert.equal(detailBody.payroll.periodStart, "2026-12-01");
  assert.equal(detailBody.payroll.periodEnd, "2026-12-31");
  assert.equal(detailBody.payroll.payDate, "2027-01-01");
  assert.equal(detailBody.payroll.items.length, 1);
  assert.equal(detailBody.payroll.items[0].name, "Alice Example");
  assert.equal(detailBody.payroll.items[0].amount, "100.25");
  assert.equal(detailBody.payroll.items[0].currency, "USD");

  payrolls = [{ ...payrolls[0], companyId: "company-2" }];
  const notFound = await payrollIdRoute.GET(
    new Request(`${ORIGIN}/api/payroll/${CREATED_PAYROLL_ID}`),
    { params: Promise.resolve({ id: CREATED_PAYROLL_ID }) },
  );
  assert.equal(notFound.status, 404);
  assert.equal((await notFound.json()).error.code, "NOT_FOUND");
});
