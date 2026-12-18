import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { getEnvironment } from "@/lib/validation/env";
import { connectToDatabase } from "@/lib/db/mongodb";
import { SessionModel } from "@/lib/db/models/session.model";
import { UserModel, type UserRecord } from "@/lib/db/models/user.model";

export const SESSION_COOKIE_NAME = "paynix_session";
const SESSION_DURATION_SECONDS = 60 * 60 * 24 * 7;

export type AuthenticatedUser = Pick<
  UserRecord,
  | "_id"
  | "name"
  | "email"
  | "walletAddress"
  | "walletVerified"
  | "walletVerifiedAt"
  | "walletChainId"
  | "walletProvider"
  | "onboardingCompletedAt"
>;

function hashToken(token: string) {
  const { SESSION_SECRET } = getEnvironment();
  return createHash("sha256")
    .update(`${SESSION_SECRET}:${token}`)
    .digest("hex");
}

export async function createSession(userId: UserRecord["_id"]) {
  await connectToDatabase();
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DURATION_SECONDS * 1000);

  await SessionModel.create({
    userId,
    tokenHash: hashToken(token),
    expiresAt,
  });

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    // Lax (not Strict) so the cookie is sent on the top-level redirect back from Google OAuth.
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function getAuthenticatedUser(): Promise<AuthenticatedUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  await connectToDatabase();
  const session = await SessionModel.findOne({
    tokenHash: hashToken(token),
    expiresAt: { $gt: new Date() },
    revokedAt: null,
  }).select("+tokenHash");

  if (!session) return null;
  const user = await UserModel.findById(session.userId).select(
    "_id name email walletAddress walletVerified walletVerifiedAt walletChainId walletProvider onboardingCompletedAt",
  );
  return user;
}

export async function revokeCurrentSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  if (token) {
    await connectToDatabase();
    await SessionModel.updateOne(
      { tokenHash: hashToken(token), revokedAt: null },
      { $set: { revokedAt: new Date() } },
    );
  }

  cookieStore.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: new Date(0),
  });
}
