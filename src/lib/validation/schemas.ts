import { z } from "zod";

const isPasswordLengthAllowed = (password: string) =>
  new TextEncoder().encode(password).byteLength <= 72;

const passwordSchema = z
  .string()
  .min(12, "Use at least 12 characters.")
  .max(72, "Password must be at most 72 characters.")
  .refine(isPasswordLengthAllowed, "Password must be at most 72 UTF-8 bytes.");

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password: passwordSchema,
});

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

export const paymentCreateSchema = z.object({
  receiver: z.string().trim().min(2).max(128),
  amount: moneySchema,
  tokenSymbol: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,12}$/),
  description: z.string().trim().max(300).default(""),
});

export const employeeCreateSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  walletAddress: z.string().trim().max(128).default(""),
  salaryAmount: moneySchema,
  role: z.string().trim().min(2).max(80),
});

export const employeePatchSchema = employeeCreateSchema.partial();

export const payrollCreateSchema = z.object({
  employeeIds: z.array(z.string().regex(/^[a-f\d]{24}$/i)).min(1).max(100),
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
