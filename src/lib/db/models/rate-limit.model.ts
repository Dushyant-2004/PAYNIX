import "server-only";
import mongoose, { type Model, Schema } from "mongoose";

export interface RateLimitRecord {
  _id: string;
  count: number;
  resetAt: Date;
  expiresAt: Date;
}

const rateLimitSchema = new Schema<RateLimitRecord>(
  {
    _id: { type: String, required: true },
    count: { type: Number, required: true, default: 0 },
    resetAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false, timestamps: false },
);

rateLimitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const RateLimitModel =
  (mongoose.models.RateLimit as Model<RateLimitRecord> | undefined) ??
  mongoose.model<RateLimitRecord>("RateLimit", rateLimitSchema);
