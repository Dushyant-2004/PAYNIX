import "server-only";
import mongoose, { type Model, Schema, type Types } from "mongoose";
import {
  PAYROLL_FREQUENCIES,
  SUPPORTED_PAYROLL_CURRENCIES,
  type PayrollCurrency,
  type PayrollFrequency,
} from "@/lib/payroll/constants";

export interface EmployeeRecord {
  _id: Types.ObjectId;
  companyId: Types.ObjectId;
  name: string;
  email: string;
  walletAddress: string;
  salaryAmount: string;
  salaryFrequency: PayrollFrequency;
  currency: PayrollCurrency;
  role: string;
  createdAt: Date;
  updatedAt: Date;
}

const employeeSchema = new Schema<EmployeeRecord>(
  {
    companyId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
    walletAddress: { type: String, trim: true, maxlength: 128, default: "" },
    salaryAmount: {
      type: String,
      required: true,
      match: /^(?:0|[1-9]\d{0,11})(?:\.\d{1,8})?$/,
    },
    salaryFrequency: {
      type: String,
      required: true,
      enum: [...PAYROLL_FREQUENCIES],
      default: "monthly",
    },
    currency: {
      type: String,
      required: true,
      uppercase: true,
      enum: [...SUPPORTED_PAYROLL_CURRENCIES],
      default: "USD",
    },
    role: { type: String, required: true, trim: true, maxlength: 80 },
  },
  { timestamps: true, versionKey: false },
);

employeeSchema.index({ companyId: 1, createdAt: -1 });
employeeSchema.index({ companyId: 1, email: 1 }, { unique: true });

export const EmployeeModel =
  (mongoose.models.Employee as Model<EmployeeRecord> | undefined) ??
  mongoose.model<EmployeeRecord>("Employee", employeeSchema);
