import { beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

const ORIGIN = "http://localhost:3000";
const EMPLOYEE_ID = "0123456789abcdef01234567";
let updateCalls = [];

mock.module("@/lib/db/mongodb", {
  namedExports: { connectToDatabase: async () => {} },
});
mock.module("@/lib/auth/authorization", {
  namedExports: {
    requireOnboardedUser: async () => ({ _id: "company-1", name: "Test", email: "t@example.com" }),
  },
});

const { EmployeeModel } = await import("@/lib/db/models/employee.model");
EmployeeModel.findOneAndUpdate = (filter, update, options) => {
  updateCalls.push({ filter, update, options });
  const doc = {
    _id: EMPLOYEE_ID,
    name: update.$set.name ?? "Existing Name",
    email: update.$set.email ?? "existing@example.com",
    walletAddress: update.$set.walletAddress ?? "0x52908400098527886E0F7030069857D2E4169EE7",
    salaryAmount: update.$set.salaryAmount ?? "100",
    role: update.$set.role ?? "Engineer",
  };
  return {
    select: async () => doc,
  };
};

const { resetRateLimitStore, setRateLimitStore, memoryRateLimitStore } = await import(
  "@/lib/security/rate-limit"
);
const employeeRoute = await import("@/app/api/employees/[id]/route");

beforeEach(() => {
  updateCalls = [];
  resetRateLimitStore();
  setRateLimitStore(memoryRateLimitStore);
});

function patchRequest(body) {
  return new Request(`${ORIGIN}/api/employees/${EMPLOYEE_ID}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Origin: ORIGIN },
    body: JSON.stringify(body),
  });
}

const context = { params: Promise.resolve({ id: EMPLOYEE_ID }) };

test("name-only employee PATCH leaves walletAddress and other fields untouched", async () => {
  const response = await employeeRoute.PATCH(
    patchRequest({ name: "Al", companyId: "another-company", walletVerified: true }),
    context,
  );
  assert.equal(response.status, 200);
  assert.equal(updateCalls.length, 1);
  assert.deepEqual(updateCalls[0].update.$set, { name: "Al" });
  assert.equal("walletAddress" in updateCalls[0].update.$set, false);
  assert.equal(updateCalls[0].filter.companyId, "company-1");
});

test("empty employee PATCH is rejected without writing", async () => {
  const response = await employeeRoute.PATCH(patchRequest({}), context);
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error.code, "VALIDATION_ERROR");
  assert.equal(updateCalls.length, 0);
});

test("employee PATCH updates a valid wallet address and rejects invalid ones", async () => {
  const valid = "0x52908400098527886E0F7030069857D2E4169EE7";
  const ok = await employeeRoute.PATCH(patchRequest({ walletAddress: valid }), context);
  assert.equal(ok.status, 200);
  assert.deepEqual(updateCalls[0].update.$set, { walletAddress: valid });

  updateCalls = [];
  const bad = await employeeRoute.PATCH(patchRequest({ walletAddress: "0x123" }), context);
  assert.equal(bad.status, 400);
  assert.equal(updateCalls.length, 0);
});
