import "server-only";
import mongoose, { type Model, Schema, type Types } from "mongoose";

export interface WalletNonceRecord {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  address: string;
  chainId: number;
  domain: string;
  nonceHash: string;
  issuedAt: Date;
  expiresAt: Date;
  consumedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const walletNonceSchema = new Schema<WalletNonceRecord>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    address: { type: String, required: true, lowercase: true },
    chainId: { type: Number, required: true },
    domain: { type: String, required: true },
    nonceHash: { type: String, required: true },
    issuedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
    consumedAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false },
);

walletNonceSchema.index({ userId: 1, nonceHash: 1 });
walletNonceSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const WalletNonceModel =
  (mongoose.models.WalletNonce as Model<WalletNonceRecord> | undefined) ??
  mongoose.model<WalletNonceRecord>("WalletNonce", walletNonceSchema);
