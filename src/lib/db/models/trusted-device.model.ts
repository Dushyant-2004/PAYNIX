import "server-only";
import mongoose, { type Model, Schema, type Types } from "mongoose";

export interface TrustedDeviceRecord {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  email: string;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const trustedDeviceSchema = new Schema<TrustedDeviceRecord>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
    tokenHash: { type: String, required: true, unique: true, select: false },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false },
);

trustedDeviceSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
trustedDeviceSchema.index({ userId: 1, revokedAt: 1 });

export const TrustedDeviceModel =
  (mongoose.models.TrustedDevice as Model<TrustedDeviceRecord> | undefined) ??
  mongoose.model<TrustedDeviceRecord>("TrustedDevice", trustedDeviceSchema);
