import { getAddress, keccak256, toBytes, type Address, type Hex } from "viem";
import {
  FHEVM_INPUTS_PER_PROOF,
  FHEVM_MAX_EMPLOYEE_AMOUNT_SCALED,
  FHEVM_MAX_EMPLOYEES,
} from "@/lib/fhevm/config";
import { toScaledAmount } from "@/lib/utils/money";

export type ConfidentialPayrollMetadata = {
  payrollId: Hex;
  payrollVersion: number;
  periodStart: string;
  periodEnd: string;
  payDate: string;
  currency: string;
  employeeAddresses: Address[];
};

export function derivePayrollId(id: string): Hex {
  return keccak256(toBytes(id));
}

export function deriveRecipientMetadataHash(
  metadata: ConfidentialPayrollMetadata,
): Hex {
  const canonical = JSON.stringify({
    payrollId: metadata.payrollId.toLowerCase(),
    payrollVersion: metadata.payrollVersion,
    periodStart: metadata.periodStart,
    periodEnd: metadata.periodEnd,
    payDate: metadata.payDate,
    currency: metadata.currency,
    employeeAddresses: metadata.employeeAddresses.map((address) =>
      getAddress(address).toLowerCase(),
    ),
  });
  return keccak256(toBytes(canonical));
}

export function validateConfidentialAmounts(amounts: readonly string[]) {
  if (amounts.length === 0 || amounts.length > FHEVM_MAX_EMPLOYEES) {
    throw new RangeError(
      `Payroll must contain between 1 and ${FHEVM_MAX_EMPLOYEES} employees.`,
    );
  }
  return amounts.map((amount) => {
    const scaled = toScaledAmount(amount);
    if (scaled <= 0n || scaled > FHEVM_MAX_EMPLOYEE_AMOUNT_SCALED) {
      throw new RangeError("An employee amount is outside the supported FHEVM range.");
    }
    return scaled;
  });
}

export function chunkConfidentialAmounts<T>(values: readonly T[]) {
  const chunks: T[][] = [];
  for (let index = 0; index < values.length; index += FHEVM_INPUTS_PER_PROOF) {
    chunks.push(values.slice(index, index + FHEVM_INPUTS_PER_PROOF));
  }
  return chunks;
}
