import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { getEnvironment } from "@/lib/validation/env";
import { connectToDatabase } from "@/lib/db/mongodb";
import { SessionModel } from "@/lib/db/models/session.model";
import { UserModel, type UserRecord } from "@/lib/db/models/user.model";
import { revokeTrustedEmailOnAccountSwitch } from "@/lib/auth/trusted";

const LEGACY_SESSION_COOKIE_NAME = "paynix_session";
export const SESSION_COOKIE_NAME =
  process.env.NODE_ENV === "production" ? "__Host-paynix_session" : LEGACY_SESSION_COOKIE_NAME;
const SESSION_DURATION_SECONDS = 60 * 60 * 24 * 7;
const DEFAULT_IDLE_TIMEOUT_SECONDS = 60 * 60 * 24;
const SESSION_ACTIVITY_WRITE_INTERVAL_MS = 5 * 60 * 1000;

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

function idleTimeoutSeconds() {
  const raw = Number(getEnvironment().SESSION_IDLE_TIMEOUT_SECONDS);
  if (!Number.isFinite(raw) || raw < 300) return DEFAULT_IDLE_TIMEOUT_SECONDS;
  return Math.min(raw, SESSION_DURATION_SECONDS);
}

function readSessionTokens(cookieStore: Awaited<ReturnType<typeof cookies>>) {
  const tokens = [cookieStore.get(SESSION_COOKIE_NAME)?.value];
  if (SESSION_COOKIE_NAME !== LEGACY_SESSION_COOKIE_NAME) {
    tokens.push(cookieStore.get(LEGACY_SESSION_COOKIE_NAME)?.value);
  }
  return tokens.filter((value): value is string => Boolean(value));
}

function findSession(token: string, now: Date, idleCutoff: Date) {
  return SessionModel.findOne({
    tokenHash: hashToken(token),
    expiresAt: { $gt: now },
    revokedAt: null,
    $or: [
      { lastSeenAt: { $gt: idleCutoff } },
      { lastSeenAt: { $exists: false }, createdAt: { $gt: idleCutoff } },
    ],
  }).select("_id userId lastSeenAt");
}

function clearSessionCookies(cookieStore: Awaited<ReturnType<typeof cookies>>) {
  const options = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: 0,
  };
  cookieStore.set(SESSION_COOKIE_NAME, "", options);
  if (SESSION_COOKIE_NAME !== LEGACY_SESSION_COOKIE_NAME) {
    cookieStore.set(LEGACY_SESSION_COOKIE_NAME, "", options);
  }
}

export async function createSession(userId: UserRecord["_id"]) {
  await connectToDatabase();
  await revokeTrustedEmailOnAccountSwitch(userId);
  const cookieStore = await cookies();

  // Rotate any session already attached to this browser so a pre-login token cannot be reused.
  const existingTokens = readSessionTokens(cookieStore);
  if (existingTokens.length > 0) {
    const now = new Date();
    await SessionModel.updateMany(
      { tokenHash: { $in: existingTokens.map(hashToken) }, revokedAt: null },
      { $set: { revokedAt: now, expiresAt: now } },
    );
  }

  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_DURATION_SECONDS * 1000);

  await SessionModel.create({
    userId,
    tokenHash: hashToken(token),
    expiresAt,
    lastSeenAt: now,
  });

  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    // Lax (not Strict) so the cookie is sent on the top-level redirect back from Google OAuth.
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
  if (SESSION_COOKIE_NAME !== LEGACY_SESSION_COOKIE_NAME && cookieStore.get(LEGACY_SESSION_COOKIE_NAME)) {
    cookieStore.set(LEGACY_SESSION_COOKIE_NAME, "", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
  }
}

export async function getAuthenticatedUser(): Promise<AuthenticatedUser | null> {
  const cookieStore = await cookies();
  const tokens = readSessionTokens(cookieStore);
  if (tokens.length === 0) return null;

  await connectToDatabase();
  const now = new Date();
  const idleCutoff = new Date(now.getTime() - idleTimeoutSeconds() * 1000);
  let session: Awaited<ReturnType<typeof findSession>> = null;
  for (const token of tokens) {
    const found = await findSession(token, now, idleCutoff);
    if (found) {
      session = found;
      break;
    }
  }
  if (!session) return null;

  if (
    !session.lastSeenAt ||
    now.getTime() - session.lastSeenAt.getTime() > SESSION_ACTIVITY_WRITE_INTERVAL_MS
  ) {
    await SessionModel.updateOne(
      { _id: session._id, revokedAt: null },
      { $set: { lastSeenAt: now } },
    );
  }

  const user = await UserModel.findById(session.userId).select(
    "_id name email emailVerified walletAddress walletVerified walletVerifiedAt walletChainId walletProvider onboardingCompletedAt",
  );
  if (!user || !user.emailVerified) {
    const revokedAt = new Date();
    await SessionModel.updateOne(
      { _id: session._id, revokedAt: null },
      { $set: { revokedAt, expiresAt: revokedAt } },
    );
    return null;
  }
  return user;
}

export async function revokeCurrentSession() {
  const cookieStore = await cookies();
  const tokens = readSessionTokens(cookieStore);

  try {
    if (tokens.length > 0) {
      await connectToDatabase();
      const now = new Date();
      await SessionModel.updateMany(
        { tokenHash: { $in: tokens.map(hashToken) }, revokedAt: null },
        { $set: { revokedAt: now, expiresAt: now } },
      );
    }
  } finally {
    clearSessionCookies(cookieStore);
  }
}
