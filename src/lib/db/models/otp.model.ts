import "server-only";
import mongoose, { type Model, Schema, type Types } from "mongoose";

export interface OtpRecord {
  _id: Types.ObjectId;
  email: string;
  codeHash: string;
  attempts: number;
  expiresAt: Date;
  consumedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const otpSchema = new Schema<OtpRecord>(
  {
    email: { type: String, required: true, lowercase: true, trim: true, index: true },
    codeHash: { type: String, required: true },
    attempts: { type: Number, default: 0, required: true },
    expiresAt: { type: Date, required: true },
    consumedAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false },
);

otpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const OtpModel =
  (mongoose.models.Otp as Model<OtpRecord> | undefined) ??
  mongoose.model<OtpRecord>("Otp", otpSchema);
