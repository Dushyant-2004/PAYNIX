import "server-only";
import mongoose, { type Model, Schema, type Types } from "mongoose";

export interface EmployeeRecord {
  _id: Types.ObjectId;
  companyId: Types.ObjectId;
  name: string;
  email: string;
  walletAddress: string;
  salaryAmount: string;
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
    role: { type: String, required: true, trim: true, maxlength: 80 },
  },
  { timestamps: true, versionKey: false },
);

employeeSchema.index({ companyId: 1, createdAt: -1 });
employeeSchema.index({ companyId: 1, email: 1 }, { unique: true });

export const EmployeeModel =
  (mongoose.models.Employee as Model<EmployeeRecord> | undefined) ??
  mongoose.model<EmployeeRecord>("Employee", employeeSchema);
