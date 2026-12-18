import "server-only";
import mongoose, { type Model, Schema, type Types } from "mongoose";

export interface GoogleOAuthFlowRecord {
  _id: Types.ObjectId;
  stateHash: string;
  nonceHash: string;
  expiresAt: Date;
  consumedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const googleOAuthFlowSchema = new Schema<GoogleOAuthFlowRecord>(
  {
    stateHash: { type: String, required: true, unique: true },
    nonceHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    consumedAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false },
);

googleOAuthFlowSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
googleOAuthFlowSchema.index(
  { stateHash: 1, consumedAt: 1 },
  { unique: true, partialFilterExpression: { consumedAt: null } },
);

export const GoogleOAuthFlowModel =
  (mongoose.models.GoogleOAuthFlow as Model<GoogleOAuthFlowRecord> | undefined) ??
  mongoose.model<GoogleOAuthFlowRecord>("GoogleOAuthFlow", googleOAuthFlowSchema);

export async function consumeGoogleOAuthFlow(
  stateHash: string,
  nonceHash: string,
  now = new Date(),
) {
  return GoogleOAuthFlowModel.findOneAndUpdate(
    {
      stateHash,
      nonceHash,
      consumedAt: null,
      expiresAt: { $gt: now },
    },
    { $set: { consumedAt: now } },
    { returnDocument: "after" },
  );
}
