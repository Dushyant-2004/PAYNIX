import "server-only";
import mongoose, { type Model, Schema, type Types } from "mongoose";

export interface PaymentRecord {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  sender: string;
  receiver: string;
  amount: string;
  tokenSymbol: string;
  description: string;
  status: "pending" | "completed" | "failed";
  reference: string;
  createdAt: Date;
  updatedAt: Date;
}

const paymentSchema = new Schema<PaymentRecord>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    sender: { type: String, required: true, maxlength: 80 },
    receiver: { type: String, required: true, maxlength: 128 },
    amount: {
      type: String,
      required: true,
      match: /^(?:0|[1-9]\d{0,11})(?:\.\d{1,8})?$/,
    },
    tokenSymbol: {
      type: String,
      required: true,
      uppercase: true,
      match: /^[A-Z0-9]{2,12}$/,
    },
    description: { type: String, trim: true, maxlength: 300, default: "" },
    status: {
      type: String,
      enum: ["pending", "completed", "failed"],
      default: "pending",
      required: true,
    },
    reference: { type: String, required: true, unique: true },
  },
  { timestamps: true, versionKey: false },
);

paymentSchema.index({ userId: 1, createdAt: -1 });

export const PaymentModel =
  (mongoose.models.Payment as Model<PaymentRecord> | undefined) ??
  mongoose.model<PaymentRecord>("Payment", paymentSchema);
