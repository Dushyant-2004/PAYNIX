import "server-only";
import mongoose, { type Model, Schema, type Types } from "mongoose";

export interface UserRecord {
  _id: Types.ObjectId;
  name: string;
  email: string;
  passwordHash?: string;
  role: "user";
  walletAddress?: string;
  walletVerified: boolean;
  walletVerifiedAt?: Date;
  walletChainId?: number;
  walletProvider?: string;
  onboardingCompletedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<UserRecord>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    passwordHash: { type: String, select: false },
    role: { type: String, enum: ["user"], default: "user", required: true },
    walletAddress: { type: String, lowercase: true, trim: true, unique: true, sparse: true },
    walletVerified: { type: Boolean, default: false },
    walletVerifiedAt: { type: Date },
    walletChainId: { type: Number },
    walletProvider: { type: String },
    onboardingCompletedAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false },
);

export const UserModel =
  (mongoose.models.User as Model<UserRecord> | undefined) ??
  mongoose.model<UserRecord>("User", userSchema);
