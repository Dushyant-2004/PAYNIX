import "server-only";
import mongoose, { type Model, Schema, type Types } from "mongoose";
import {
  PAYROLL_FREQUENCIES,
  PAYROLL_RUN_TYPES,
  PAYROLL_STATUSES,
  SUPPORTED_PAYROLL_CURRENCIES,
  type PayrollCurrency,
  type PayrollFrequency,
  type PayrollRunType,
  type PayrollStatus,
} from "@/lib/payroll/constants";

export interface PayrollItemRecord {
  employeeId: Types.ObjectId | null;
  name: string;
  email: string;
  role: string;
  walletAddress: string;
  salaryFrequency: PayrollFrequency;
  amount: string;
  currency: PayrollCurrency;
}

export interface PayrollStatusEventRecord {
  status: PayrollStatus;
  action: string;
  at: Date;
  by: Types.ObjectId;
  note?: string;
}

export interface PayrollExecutionRecord {
  mode: "simulated";
  fundsMoved: boolean;
  reference: string;
  recordedAt: Date;
}

export interface PayrollFhevmCommitmentRecord {
  chainId: 97;
  contractAddress: string;
  commitmentId: string;
  payrollId: string;
  payrollVersion: number;
  recipientMetadataHash: string;
  intentNonce: string;
  transactionHash: string;
  blockNumber: number;
  employerAddress: string;
  employeeAddresses: string[];
  confirmedAt: Date;
}

export interface PayrollRecord {
  _id: Types.ObjectId;
  companyId: Types.ObjectId;
  employeeIds: Types.ObjectId[];
  totalAmount: string;
  status: PayrollStatus;
  reference: string;
  idempotencyKey?: string;
  requestHash?: string;
  runType?: PayrollRunType;
  runKey?: string;
  periodKey?: string;
  frequency?: PayrollFrequency;
  periodStart?: string;
  periodEnd?: string;
  payDate?: string;
  currency?: PayrollCurrency;
  items?: PayrollItemRecord[];
  statusHistory?: PayrollStatusEventRecord[];
  reason?: string;
  correctsPayrollId?: Types.ObjectId;
  legacyStatus?: string;
  legacyMigratedAt?: Date;
  approvedAt?: Date;
  processingAt?: Date;
  paidAt?: Date;
  failedAt?: Date;
  failureReason?: string;
  execution?: PayrollExecutionRecord;
  fhevmCommitments?: PayrollFhevmCommitmentRecord[];
  createdAt: Date;
  updatedAt: Date;
}

const payrollItemSchema = new Schema<PayrollItemRecord>(
  {
    employeeId: { type: Schema.Types.ObjectId, ref: "Employee", default: null },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    role: { type: String, required: true, trim: true, maxlength: 80 },
    walletAddress: { type: String, trim: true, maxlength: 128, default: "" },
    salaryFrequency: {
      type: String,
      required: true,
      enum: [...PAYROLL_FREQUENCIES],
    },
    amount: {
      type: String,
      required: true,
      match: /^(?:0|[1-9]\d{0,11})(?:\.\d{1,8})?$/,
    },
    currency: {
      type: String,
      required: true,
      uppercase: true,
      enum: [...SUPPORTED_PAYROLL_CURRENCIES],
      default: "USD",
    },
  },
  { _id: false },
);

const payrollStatusEventSchema = new Schema<PayrollStatusEventRecord>(
  {
    status: { type: String, required: true, enum: [...PAYROLL_STATUSES] },
    action: { type: String, required: true, trim: true, maxlength: 40 },
    at: { type: Date, required: true },
    by: { type: Schema.Types.ObjectId, ref: "User", required: true },
    note: { type: String, trim: true, maxlength: 300 },
  },
  { _id: false },
);

const payrollExecutionSchema = new Schema<PayrollExecutionRecord>(
  {
    mode: { type: String, required: true, enum: ["simulated"] },
    fundsMoved: {
      type: Boolean,
      required: true,
      default: false,
      validate: {
        validator: (value: boolean) => value === false,
        message: "Simulated payroll execution must keep fundsMoved false.",
      },
    },
    reference: { type: String, required: true, trim: true, maxlength: 80 },
    recordedAt: { type: Date, required: true },
  },
  { _id: false },
);

const payrollFhevmCommitmentSchema = new Schema<PayrollFhevmCommitmentRecord>(
  {
    chainId: { type: Number, required: true, enum: [97] },
    contractAddress: { type: String, required: true, lowercase: true },
    commitmentId: { type: String, required: true, lowercase: true },
    payrollId: { type: String, required: true, lowercase: true },
    payrollVersion: { type: Number, required: true, min: 1, max: 0xffffffff },
    recipientMetadataHash: { type: String, required: true, lowercase: true },
    intentNonce: { type: String, required: true, lowercase: true },
    transactionHash: { type: String, required: true, lowercase: true },
    blockNumber: { type: Number, required: true, min: 0 },
    employerAddress: { type: String, required: true, lowercase: true },
    employeeAddresses: {
      type: [{ type: String, required: true, lowercase: true }],
      required: true,
      validate: {
        validator: (addresses: string[]) =>
          addresses.length > 0 &&
          addresses.length <= 100 &&
          new Set(addresses).size === addresses.length,
        message: "FHEVM commitment must have unique employee addresses.",
      },
    },
    confirmedAt: { type: Date, required: true },
  },
  { _id: false },
);

const payrollSchema = new Schema<PayrollRecord>(
  {
    companyId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    employeeIds: [{ type: Schema.Types.ObjectId, ref: "Employee", required: true }],
    totalAmount: {
      type: String,
      required: true,
      match: /^(?:0|[1-9]\d{0,13})(?:\.\d{1,8})?$/,
    },
    status: {
      type: String,
      enum: [...PAYROLL_STATUSES],
      default: "draft",
      required: true,
    },
    reference: { type: String, required: true, unique: true },
    idempotencyKey: { type: String, trim: true, maxlength: 64 },
    requestHash: { type: String, trim: true, maxlength: 64 },
    runType: { type: String, enum: [...PAYROLL_RUN_TYPES] },
    runKey: { type: String, trim: true, maxlength: 200 },
    periodKey: { type: String, trim: true, maxlength: 120 },
    frequency: { type: String, enum: [...PAYROLL_FREQUENCIES] },
    periodStart: { type: String, match: /^\d{4}-\d{2}-\d{2}$/ },
    periodEnd: { type: String, match: /^\d{4}-\d{2}-\d{2}$/ },
    payDate: { type: String, match: /^\d{4}-\d{2}-\d{2}$/ },
    currency: {
      type: String,
      uppercase: true,
      enum: [...SUPPORTED_PAYROLL_CURRENCIES],
    },
    items: { type: [payrollItemSchema], default: undefined },
    statusHistory: { type: [payrollStatusEventSchema], default: undefined },
    reason: { type: String, trim: true, maxlength: 300 },
    correctsPayrollId: { type: Schema.Types.ObjectId, ref: "Payroll" },
    legacyStatus: { type: String, trim: true, maxlength: 40 },
    legacyMigratedAt: { type: Date },
    approvedAt: { type: Date },
    processingAt: { type: Date },
    paidAt: { type: Date },
    failedAt: { type: Date },
    failureReason: { type: String, trim: true, maxlength: 300 },
    execution: { type: payrollExecutionSchema },
    fhevmCommitments: { type: [payrollFhevmCommitmentSchema], default: [] },
  },
  { timestamps: true, versionKey: false },
);

payrollSchema.index({ companyId: 1, createdAt: -1 });
payrollSchema.index({ companyId: 1, periodKey: 1 });
payrollSchema.index({ companyId: 1, status: 1, paidAt: -1 });
payrollSchema.index(
  { companyId: 1, runKey: 1 },
  { unique: true, partialFilterExpression: { runKey: { $type: "string" } } },
);
payrollSchema.index(
  { companyId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } },
);

// Future status transitions must validate update operations, especially execution.fundsMoved.
payrollSchema.pre(["findOneAndUpdate", "updateOne", "updateMany"], function () {
  this.setOptions({ runValidators: true });
});

export const PayrollModel =
  (mongoose.models.Payroll as Model<PayrollRecord> | undefined) ??
  mongoose.model<PayrollRecord>("Payroll", payrollSchema);
