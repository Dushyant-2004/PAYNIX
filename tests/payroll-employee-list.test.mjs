import { beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

const COMPANY_ID = "fedcba9876543210fedcba98";
const EMPLOYEE_WALLET = "0x52908400098527886e0f7030069857d2e4169ee7";
let capturedFilter;

mock.module("@/lib/db/mongodb", {
  namedExports: { connectToDatabase: async () => {} },
});
mock.module("@/lib/auth/authorization", {
  namedExports: {
    requireOnboardedUser: async () => ({
      _id: COMPANY_ID,
      walletAddress: EMPLOYEE_WALLET,
      walletVerified: true,
      walletChainId: 97,
    }),
  },
});

const { PayrollModel } = await import("@/lib/db/models/payroll.model");
const record = {
  _id: { toString: () => "abcdefabcdefabcdefabcdef" },
  companyId: "another-company",
  status: "draft",
  totalAmount: "999999",
  items: [{ amount: "999999", walletAddress: EMPLOYEE_WALLET }],
  fhevmCommitments: [
    {
      commitmentId: `0x${"a".repeat(64)}`,
      payrollVersion: 1,
      confirmedAt: new Date("2026-12-01T00:00:00.000Z"),
    },
  ],
};

PayrollModel.find = (filter) => {
  capturedFilter = filter;
  return {
    select: () => ({
      sort: () => ({
        skip: () => ({
          limit: () => ({ lean: async () => [record] }),
        }),
      }),
    }),
  };
};
PayrollModel.countDocuments = async () => 1;

const { resetRateLimitStore, setRateLimitStore, memoryRateLimitStore } = await import(
  "@/lib/security/rate-limit"
);
const employeePayrollRoute = await import("@/app/api/payroll/employee/route");

beforeEach(() => {
  capturedFilter = null;
  resetRateLimitStore();
  setRateLimitStore(memoryRateLimitStore);
});

test("employee payroll listing is scoped by verified wallet and omits plaintext values", async () => {
  const response = await employeePayrollRoute.GET(
    new Request("http://localhost:3000/api/payroll/employee?limit=10"),
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.items.length, 1);
  assert.equal(body.items[0].commitmentId, `0x${"a".repeat(64)}`);
  assert.equal("totalAmount" in body.items[0], false);
  assert.equal("items" in body.items[0], false);
  assert.equal("salaryAmount" in body.items[0], false);
  assert.deepEqual(capturedFilter["items.walletAddress"], {
    $regex: `^${EMPLOYEE_WALLET}$`,
    $options: "i",
  });
  assert.deepEqual(capturedFilter.companyId, { $ne: COMPANY_ID });
});
