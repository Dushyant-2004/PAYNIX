import { beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { ApiError } from "@/lib/api/api-error";

const ORIGIN = "http://localhost:3000";
const COMPANY_ID = "fedcba9876543210fedcba98";
const OTHER_COMPANY_ID = "company-2";
const PAYROLL_ID = "abcdefabcdefabcdefabcdef";
const EMPLOYEE_ID = "0123456789abcdef01234567";
const ACTOR_ID = COMPANY_ID;
const CREATED_AT = new Date("2026-01-01T00:00:00.000Z");

let payrolls = [];
let findQueries = [];
let updateCalls = [];
let authError = null;
let failNextUpdate = false;

mock.module("@/lib/db/mongodb", {
  namedExports: { connectToDatabase: async () => {} },
});
mock.module("@/lib/auth/authorization", {
  namedExports: {
    requireOnboardedUser: async () => {
      if (authError) throw authError;
      return { _id: ACTOR_ID };
    },
  },
});

const { PayrollModel } = await import("@/lib/db/models/payroll.model");

function matchesFilter(doc, filter) {
  return Object.entries(filter).every(([key, expected]) => {
    const actual = doc[key];
    const actualValue = actual?.toString?.() ?? String(actual);
    const expectedValue = expected?.toString?.() ?? String(expected);
    return actualValue === expectedValue;
  });
}

function applyUpdate(doc, update) {
  if (update.$set) {
    for (const [key, value] of Object.entries(update.$set)) {
      doc[key] = value;
    }
  }
  if (update.$unset) {
    for (const key of Object.keys(update.$unset)) {
      delete doc[key];
    }
  }
  if (update.$push) {
    for (const [key, value] of Object.entries(update.$push)) {
      doc[key] = [...(doc[key] ?? []), value];
    }
  }
}

PayrollModel.findOne = (filter) => {
  findQueries.push(filter);
  const result = payrolls.find((payroll) => matchesFilter(payroll, filter)) ?? null;
  return {
    select: () => ({ lean: async () => result }),
    lean: async () => result,
  };
};

PayrollModel.findOneAndUpdate = (filter, update, options) => {
  updateCalls.push({ filter, update, options });
  let result = payrolls.find((payroll) => matchesFilter(payroll, filter)) ?? null;
  if (result && !failNextUpdate) {
    applyUpdate(result, update);
  } else if (failNextUpdate) {
    failNextUpdate = false;
    result = null;
  }
  return { lean: async () => result };
};

const { resetRateLimitStore, setRateLimitStore, memoryRateLimitStore } = await import(
  "@/lib/security/rate-limit"
);
const payrollIdRoute = await import("@/app/api/payroll/[id]/route");

beforeEach(() => {
  payrolls = [];
  findQueries = [];
  updateCalls = [];
  authError = null;
  failNextUpdate = false;
  resetRateLimitStore();
  setRateLimitStore(memoryRateLimitStore);
});

function draftPayroll(overrides = {}) {
  return {
    _id: PAYROLL_ID,
    companyId: COMPANY_ID,
    employeeIds: [EMPLOYEE_ID],
    totalAmount: "100.00",
    currency: "USD",
    items: [
      { walletAddress: "0x52908400098527886e0f7030069857d2e4169ee7" },
    ],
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
        employeeAddresses: ["0x52908400098527886e0f7030069857d2e4169ee7"],
        confirmedAt: CREATED_AT,
      },
    ],
    status: "draft",
    reference: "payroll-reference",
    runType: "regular",
    frequency: "monthly",
    periodStart: "2026-12-01",
    periodEnd: "2026-12-31",
    payDate: "2027-01-01",
    createdAt: CREATED_AT,
    statusHistory: [
      {
        status: "draft",
        action: "created",
        at: CREATED_AT,
        by: ACTOR_ID,
      },
    ],
    ...overrides,
  };
}

function patchRequest(body) {
  return new Request(`${ORIGIN}/api/payroll/${PAYROLL_ID}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Origin: ORIGIN },
    body: JSON.stringify(body),
  });
}

const context = { params: Promise.resolve({ id: PAYROLL_ID }) };

async function patchAction(body) {
  return payrollIdRoute.PATCH(patchRequest(body), context);
}

test("payroll workflow follows valid transitions and records actor, timestamp, and action history", async () => {
  payrolls = [draftPayroll()];

  const approved = await patchAction({ action: "approve" });
  assert.equal(approved.status, 200);
  const approvedBody = await approved.json();
  assert.equal(approvedBody.payroll.status, "approved");
  assert.equal(typeof approvedBody.payroll.approvedAt, "string");
  assert.equal(approvedBody.notice, "Payroll approved. No payment was executed.");
  assert.equal(approvedBody.payroll.statusHistory.length, 2);
  assert.equal(approvedBody.payroll.statusHistory[1].action, "approve");
  assert.equal(approvedBody.payroll.statusHistory[1].status, "approved");
  assert.equal(approvedBody.payroll.statusHistory[1].by, ACTOR_ID);
  assert.equal(typeof approvedBody.payroll.statusHistory[1].at, "string");
  assert.deepEqual(updateCalls[0].filter, {
    _id: PAYROLL_ID,
    companyId: COMPANY_ID,
    status: "draft",
  });
  assert.deepEqual(updateCalls[0].options, { new: true, runValidators: true });

  const processing = await patchAction({ action: "process" });
  assert.equal(processing.status, 200);
  const processingBody = await processing.json();
  assert.equal(processingBody.payroll.status, "processing");
  assert.equal(typeof processingBody.payroll.processingAt, "string");

  const missingReason = await patchAction({ action: "fail" });
  assert.equal(missingReason.status, 400);
  assert.equal((await missingReason.json()).error.code, "VALIDATION_ERROR");
  assert.equal(updateCalls.length, 2);

  const failed = await patchAction({
    action: "fail",
    failureReason: "Bank batch rejected",
  });
  assert.equal(failed.status, 200);
  const failedBody = await failed.json();
  assert.equal(failedBody.payroll.status, "failed");
  assert.equal(failedBody.payroll.failureReason, "Bank batch rejected");
  assert.equal(typeof failedBody.payroll.failedAt, "string");
  assert.equal(
    failedBody.payroll.statusHistory.at(-1).note,
    "Bank batch rejected",
  );

  const retried = await patchAction({ action: "retry" });
  assert.equal(retried.status, 200);
  const retriedBody = await retried.json();
  assert.equal(retriedBody.payroll.status, "approved");
  assert.equal(retriedBody.payroll.failureReason, null);
  assert.equal(retriedBody.payroll.failedAt, null);
  assert.equal(typeof retriedBody.payroll.approvedAt, "string");

  const reopened = await patchAction({ action: "reopen" });
  assert.equal(reopened.status, 200);
  const reopenedBody = await reopened.json();
  assert.equal(reopenedBody.payroll.status, "draft");
  assert.equal(reopenedBody.payroll.approvedAt, null);
  assert.deepEqual(
    reopenedBody.payroll.statusHistory.map((event) => event.action),
    ["created", "approve", "process", "fail", "retry", "reopen"],
  );
  assert.ok(
    reopenedBody.payroll.statusHistory.every(
      (event) => event.by === ACTOR_ID && typeof event.at === "string",
    ),
  );
});

test("payroll workflow rejects invalid transitions without writing", async () => {
  const invalidCases = [
    { status: "draft", action: "process" },
    { status: "draft", action: "fail", failureReason: "Not processing" },
    { status: "draft", action: "retry" },
    { status: "approved", action: "approve" },
    { status: "approved", action: "fail", failureReason: "Not processing" },
    { status: "processing", action: "approve" },
    { status: "processing", action: "process" },
    { status: "processing", action: "reopen" },
    { status: "failed", action: "process" },
    { status: "failed", action: "reopen" },
    { status: "paid", action: "approve" },
    { status: "paid", action: "process" },
    { status: "paid", action: "fail", failureReason: "Paid already" },
    { status: "paid", action: "retry" },
    { status: "needs-review", action: "approve" },
  ];

  for (const invalid of invalidCases) {
    payrolls = [draftPayroll({ status: invalid.status })];
    findQueries = [];
    updateCalls = [];
    const body = {
      action: invalid.action,
      ...(invalid.failureReason ? { failureReason: invalid.failureReason } : {}),
    };

    const response = await patchAction(body);
    assert.equal(response.status, 409, `${invalid.status} + ${invalid.action}`);
    assert.equal((await response.json()).error.code, "INVALID_TRANSITION");
    assert.equal(updateCalls.length, 0);
  }

  payrolls = [draftPayroll()];
  const unknownAction = await patchAction({ action: "paid" });
  assert.equal(unknownAction.status, 400);
  assert.equal((await unknownAction.json()).error.code, "VALIDATION_ERROR");
  assert.equal(updateCalls.length, 0);
});

test("approval, processing, and retry reject invalid payroll records", async () => {
  const invalidDrafts = [
    draftPayroll({ employeeIds: [] }),
    draftPayroll({ totalAmount: "0" }),
    draftPayroll({ totalAmount: "not-money" }),
    draftPayroll({ currency: "EUR" }),
  ];

  for (const invalid of invalidDrafts) {
    payrolls = [invalid];
    updateCalls = [];
    const response = await patchAction({ action: "approve" });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error.code, "INVALID_PAYROLL");
    assert.equal(updateCalls.length, 0);
  }

  payrolls = [draftPayroll({ status: "approved", totalAmount: "0" })];
  updateCalls = [];
  const invalidProcessing = await patchAction({ action: "process" });
  assert.equal(invalidProcessing.status, 400);
  assert.equal((await invalidProcessing.json()).error.code, "INVALID_PAYROLL");
  assert.equal(updateCalls.length, 0);

  payrolls = [draftPayroll({ status: "failed", employeeIds: [] })];
  updateCalls = [];
  const invalidRetry = await patchAction({ action: "retry" });
  assert.equal(invalidRetry.status, 400);
  assert.equal((await invalidRetry.json()).error.code, "INVALID_PAYROLL");
  assert.equal(updateCalls.length, 0);
});

test("failure reason validation rejects missing, empty, and short reasons", async () => {
  payrolls = [draftPayroll({ status: "processing" })];

  for (const body of [
    { action: "fail" },
    { action: "fail", failureReason: "   " },
    { action: "fail", failureReason: "no" },
    { action: "fail", failureReason: "x".repeat(301) },
  ]) {
    const response = await patchAction(body);
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error.code, "VALIDATION_ERROR");
  }
  assert.equal(updateCalls.length, 0);
});

test("unauthorized and cross-company payroll actions are rejected", async () => {
  authError = new ApiError(401, "Please sign in to continue.", "UNAUTHENTICATED");
  payrolls = [draftPayroll()];
  const unauthorized = await patchAction({ action: "approve" });
  assert.equal(unauthorized.status, 401);
  assert.equal((await unauthorized.json()).error.code, "UNAUTHENTICATED");
  assert.equal(updateCalls.length, 0);

  authError = null;
  payrolls = [draftPayroll({ companyId: OTHER_COMPANY_ID })];
  const crossCompany = await patchAction({ action: "approve" });
  assert.equal(crossCompany.status, 404);
  assert.equal((await crossCompany.json()).error.code, "NOT_FOUND");
  assert.equal(updateCalls.length, 0);
  assert.equal(findQueries.at(-1).companyId, COMPANY_ID);
});

test("concurrent transition requests allow only one success and one history event", async () => {
  payrolls = [draftPayroll()];

  const responses = await Promise.all([
    patchAction({ action: "approve" }),
    patchAction({ action: "approve" }),
  ]);
  const statuses = responses.map((response) => response.status).sort();
  assert.deepEqual(statuses, [200, 409]);

  const failure = responses.find((response) => response.status === 409);
  const failureCode = (await failure.json()).error.code;
  assert.ok(
    ["INVALID_TRANSITION", "TRANSITION_CONFLICT"].includes(failureCode),
    `unexpected conflict code: ${failureCode}`,
  );

  const stored = payrolls[0];
  assert.equal(stored.status, "approved");
  const approvals = stored.statusHistory.filter(
    (event) => event.action === "approve",
  );
  assert.equal(approvals.length, 1);
  assert.equal(stored.statusHistory.length, 2);
});

test("a lost atomic update race returns a transition conflict without writing history", async () => {
  payrolls = [draftPayroll()];
  failNextUpdate = true;

  const response = await patchAction({ action: "approve" });
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error.code, "TRANSITION_CONFLICT");
  assert.equal(payrolls[0].status, "draft");
  assert.equal(payrolls[0].statusHistory.length, 1);
});
