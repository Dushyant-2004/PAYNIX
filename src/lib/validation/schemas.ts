import { z } from "zod";
import {
  PAYROLL_FREQUENCIES,
  PAYROLL_RUN_TYPES,
  SUPPORTED_PAYROLL_CURRENCIES,
} from "@/lib/payroll/constants";
import { isPeriodAligned, isValidIsoDate } from "@/lib/payroll/periods";

const isPasswordLengthAllowed = (password: string) =>
  new TextEncoder().encode(password).byteLength <= 72;

export const loginSchema = z.object({
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(1).max(72).refine(isPasswordLengthAllowed),
});

export const otpSendSchema = z.object({
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
});

export const otpVerifySchema = z.object({
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  code: z.string().regex(/^\d{6}$/),
});

const walletAddressSchema = z.string().trim().regex(/^0x[a-fA-F0-9]{40}$/);
const optionalEvmAddressSchema = z.union([z.literal(""), walletAddressSchema]);

export const walletNonceSchema = z.object({
  address: walletAddressSchema,
  chainId: z.number().int().positive(),
});

export const walletVerifySchema = walletNonceSchema.extend({
  nonce: z.string().regex(/^[a-f0-9]{32}$/),
  signature: z.string().regex(/^0x[a-fA-F0-9]{130}$/),
});

export const moneySchema = z
  .string()
  .regex(/^(?:0|[1-9]\d{0,11})(?:\.\d{1,8})?$/, "Enter an amount with up to 8 decimals.")
  .refine((value) => /[1-9]/.test(value), "Amount must be greater than zero.");

export const payrollCurrencySchema = z.enum([...SUPPORTED_PAYROLL_CURRENCIES]);

export const payrollFrequencySchema = z.enum([...PAYROLL_FREQUENCIES]);

export const payrollRunTypeSchema = z.enum([...PAYROLL_RUN_TYPES]);

export const payrollActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve") }),
  z.object({ action: z.literal("process") }),
  z.object({
    action: z.literal("fail"),
    failureReason: z.string().trim().min(3).max(300),
  }),
  z.object({ action: z.literal("retry") }),
  z.object({ action: z.literal("reopen") }),
]);

export const fhevmCommitmentConfirmationSchema = z.object({
  transactionHash: z.string().regex(/^0x[a-fA-F0-9]{64}$/).transform((value) => value.toLowerCase()),
  payrollVersion: z.number().int().min(1).max(0xffffffff),
  intentNonce: z.string().regex(/^0x[a-fA-F0-9]{64}$/).transform((value) => value.toLowerCase()),
  recipientMetadataHash: z.string().regex(/^0x[a-fA-F0-9]{64}$/).transform((value) => value.toLowerCase()),
});

export const isoDateSchema = z
  .string()
  .trim()
  .refine(isValidIsoDate, "Enter a valid date in YYYY-MM-DD format.");

export const employeeIdSchema = z.string().regex(/^[a-f\d]{24}$/i);

export const paymentCreateSchema = z.object({
  receiver: z.string().trim().min(2).max(128),
  amount: moneySchema,
  tokenSymbol: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,12}$/),
  description: z.string().trim().max(300).default(""),
});

export const employeeCreateSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  walletAddress: optionalEvmAddressSchema.default(""),
  salaryAmount: moneySchema,
  salaryFrequency: payrollFrequencySchema.default("monthly"),
  currency: payrollCurrencySchema.default("USD"),
  role: z.string().trim().min(2).max(80),
});

// Dedicated PATCH schema: no create-time defaults, so omitted fields stay untouched.
export const employeePatchSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()).optional(),
  walletAddress: optionalEvmAddressSchema.optional(),
  salaryAmount: moneySchema.optional(),
  salaryFrequency: payrollFrequencySchema.optional(),
  currency: payrollCurrencySchema.optional(),
  role: z.string().trim().min(2).max(80).optional(),
});

export const payrollCreateSchema = z.object({
  employeeIds: z.array(z.string().regex(/^[a-f\d]{24}$/i)).min(1).max(100),
});

export const payrollCreateV2Schema = z
  .object({
    runType: payrollRunTypeSchema.default("regular"),
    employeeIds: z.array(employeeIdSchema).min(1).max(100),
    frequency: payrollFrequencySchema,
    periodStart: isoDateSchema,
    periodEnd: isoDateSchema,
    payDate: isoDateSchema,
    reason: z.string().trim().min(3).max(300).optional(),
    correctsPayrollId: employeeIdSchema.optional(),
    idempotencyKey: z.string().uuid().optional(),
  })
  .superRefine((value, ctx) => {
    if (new Set(value.employeeIds).size !== value.employeeIds.length) {
      ctx.addIssue({
        code: "custom",
        path: ["employeeIds"],
        message: "Duplicate employees are not allowed.",
      });
    }

    if (!isPeriodAligned(value.frequency, value.periodStart, value.periodEnd)) {
      ctx.addIssue({
        code: "custom",
        path: ["periodStart"],
        message: "The period does not align with the selected frequency.",
      });
    }

    const payDateIsValid =
      value.runType === "regular"
        ? value.payDate >= value.periodEnd
        : value.payDate >= value.periodStart;
    if (!payDateIsValid) {
      ctx.addIssue({
        code: "custom",
        path: ["payDate"],
        message:
          value.runType === "regular"
            ? "Pay date must be on or after the period end."
            : "Pay date must be on or after the period start.",
      });
    }

    if (value.runType === "regular" && value.correctsPayrollId) {
      ctx.addIssue({
        code: "custom",
        path: ["correctsPayrollId"],
        message: "Only correction payrolls can reference another payroll.",
      });
    }

    if (value.runType === "off-cycle" && !value.reason) {
      ctx.addIssue({
        code: "custom",
        path: ["reason"],
        message: "An off-cycle payroll requires a reason.",
      });
    }

    if (value.runType === "correction") {
      if (!value.reason) {
        ctx.addIssue({
          code: "custom",
          path: ["reason"],
          message: "A correction payroll requires a reason.",
        });
      }
      if (!value.correctsPayrollId) {
        ctx.addIssue({
          code: "custom",
          path: ["correctsPayrollId"],
          message: "A correction payroll must reference an existing payroll.",
        });
      }
    }

    if (
      (value.runType === "off-cycle" || value.runType === "correction") &&
      !value.idempotencyKey
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["idempotencyKey"],
        message: "An idempotency key is required for off-cycle and correction payrolls.",
      });
    }
  });

export const notificationPatchSchema = z.object({
  isRead: z.boolean(),
});

export const settingsPatchSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
});

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
