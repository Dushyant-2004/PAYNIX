import "server-only";
import mongoose, { type Model, Schema, type Types } from "mongoose";

export interface PayrollRecord {
  _id: Types.ObjectId;
  companyId: Types.ObjectId;
  employeeIds: Types.ObjectId[];
  totalAmount: string;
  status: "draft" | "pending" | "completed";
  reference: string;
  createdAt: Date;
  updatedAt: Date;
}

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
      enum: ["draft", "pending", "completed"],
      default: "draft",
      required: true,
    },
    reference: { type: String, required: true, unique: true },
  },
  { timestamps: true, versionKey: false },
);

payrollSchema.index({ companyId: 1, createdAt: -1 });

export const PayrollModel =
  (mongoose.models.Payroll as Model<PayrollRecord> | undefined) ??
  mongoose.model<PayrollRecord>("Payroll", payrollSchema);
