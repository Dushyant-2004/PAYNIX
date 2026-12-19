import "server-only";
import type { Types } from "mongoose";
import { isDuplicateKeyError } from "@/lib/api/request";
import { connectToDatabase } from "@/lib/db/mongodb";
import { SessionModel } from "@/lib/db/models/session.model";
import { UserModel, type UserRecord } from "@/lib/db/models/user.model";

function verifiedEmailFields() {
  return { emailVerified: true, emailVerifiedAt: new Date() };
}

async function revokeUserSessions(userId: UserRecord["_id"]) {
  const revokedAt = new Date();
  await SessionModel.updateMany(
    { userId, revokedAt: null },
    { $set: { revokedAt, expiresAt: revokedAt } },
  );
}

async function markExistingEmailVerified(user: UserRecord) {
  await revokeUserSessions(user._id);
  const updated = await UserModel.findOneAndUpdate(
    { _id: user._id, emailVerified: { $ne: true } },
    { $set: verifiedEmailFields() },
    { new: true },
  );
  return updated ?? user;
}

// OTP verification proves control of the email address, so it also marks the account email verified.
export async function findOrCreateEmailUser(email: string, name?: string) {
  await connectToDatabase();
  const existing = await UserModel.findOne({ email });
  if (existing) {
    if (existing.emailVerified) return existing;
    return markExistingEmailVerified(existing);
  }

  const fallbackName = email.split("@")[0].slice(0, 80) || "PAYNIX user";
  try {
    return await UserModel.create({
      email,
      name: (name?.trim() || fallbackName).slice(0, 80),
      ...verifiedEmailFields(),
    });
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
    const user = await UserModel.findOne({ email });
    if (!user) throw error;
    if (user.emailVerified) return user;
    return markExistingEmailVerified(user);
  }
}

export type GoogleLinkResult =
  | { user: UserRecord; error?: never }
  | { error: "google_conflict" | "google_link_required"; user?: never };

// Google's immutable subject is the identity key. Linking by email is only allowed when the
// existing account's email ownership is already verified (OTP/Google), the same user is signed
// in, or the OTP route explicitly confirms ownership of this email.
export async function resolveGoogleUser(
  identity: { sub: string; email: string; name?: string },
  options: {
    authenticatedUserId?: Types.ObjectId | string | null;
    emailOwnershipVerified?: boolean;
  } = {},
): Promise<GoogleLinkResult> {
  await connectToDatabase();
  const email = identity.email.trim().toLowerCase();
  const sub = identity.sub.trim();

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const bySub = await UserModel.findOne({ googleSub: sub });
    if (bySub) return { user: bySub };

    const byEmail = await UserModel.findOne({ email });
    if (!byEmail) {
      const fallbackName = email.split("@")[0].slice(0, 80) || "PAYNIX user";
      try {
        const user = await UserModel.create({
          email,
          name: (identity.name?.trim() || fallbackName).slice(0, 80),
          googleSub: sub,
          ...verifiedEmailFields(),
        });
        return { user };
      } catch (error) {
        if (!isDuplicateKeyError(error)) throw error;
        continue;
      }
    }

    if (byEmail.googleSub) return { error: "google_conflict" };

    const sessionOwnsAccount = Boolean(
      options.authenticatedUserId &&
        byEmail._id.toString() === String(options.authenticatedUserId),
    );
    if (!byEmail.emailVerified && !sessionOwnsAccount && !options.emailOwnershipVerified) {
      return { error: "google_link_required" };
    }

    await revokeUserSessions(byEmail._id);
    try {
      const updated = await UserModel.findOneAndUpdate(
        {
          _id: byEmail._id,
          $or: [{ googleSub: { $exists: false } }, { googleSub: sub }],
        },
        {
          $set: {
            googleSub: sub,
            ...(byEmail.emailVerified ? {} : verifiedEmailFields()),
          },
        },
        { returnDocument: "after", runValidators: true },
      );
      if (updated) return { user: updated };
      return { error: "google_conflict" };
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
      const linked = await UserModel.findOne({ googleSub: sub });
      if (linked && linked._id.toString() === byEmail._id.toString()) {
        return { user: linked };
      }
      return { error: "google_conflict" };
    }
  }

  return { error: "google_conflict" };
}

export type EmailUser = UserRecord;
