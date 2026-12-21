import { test } from "node:test";
import assert from "node:assert/strict";
import {
  chunkConfidentialAmounts,
  derivePayrollId,
  deriveRecipientMetadataHash,
  validateConfidentialAmounts,
} from "@/lib/payroll/confidential";

const employeeA = "0x52908400098527886e0f7030069857d2e4169ee7";
const employeeB = "0x8617e340b3d01fa5f11f306f4090fd50e238070d";

test("FHEVM input proof chunks contain no more than 16 ordered salaries", () => {
  assert.deepEqual(chunkConfidentialAmounts([]), []);
  assert.deepEqual(chunkConfidentialAmounts(Array.from({ length: 17 }, (_, i) => i)).map((chunk) => chunk.length), [16, 1]);
  assert.deepEqual(chunkConfidentialAmounts(Array.from({ length: 100 }, (_, i) => i)).map((chunk) => chunk.length), [16, 16, 16, 16, 16, 16, 4]);
  assert.equal(chunkConfidentialAmounts(Array.from({ length: 100 }, (_, i) => i)).flat().at(-1), 99);
});

test("FHEVM payroll amounts use exact fixed-point bounds", () => {
  assert.deepEqual(
    validateConfidentialAmounts(["0.00000001", "999999999999.99999999"]),
    [1n, 99_999_999_999_999_999_999n],
  );
  assert.throws(() => validateConfidentialAmounts(["0"]), /outside the supported FHEVM range/);
  assert.throws(() => validateConfidentialAmounts(["1000000000000"]), /outside the supported FHEVM range/);
  assert.throws(() => validateConfidentialAmounts(Array(101).fill("1")), /between 1 and 100/);
});

test("recipient metadata hash is stable and bound to the employee list and payroll version", () => {
  const payrollId = derivePayrollId("abcdefabcdefabcdefabcdef");
  const metadata = {
    payrollId,
    payrollVersion: 1,
    periodStart: "2026-12-01",
    periodEnd: "2026-12-31",
    payDate: "2027-01-01",
    currency: "USD",
    employeeAddresses: [employeeA, employeeB],
  };
  const hash = deriveRecipientMetadataHash(metadata);
  assert.equal(deriveRecipientMetadataHash(metadata), hash);
  assert.notEqual(
    deriveRecipientMetadataHash({ ...metadata, payrollVersion: 2 }),
    hash,
  );
  assert.notEqual(
    deriveRecipientMetadataHash({
      ...metadata,
      employeeAddresses: [employeeA],
    }),
    hash,
  );
});
