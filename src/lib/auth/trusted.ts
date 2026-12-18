import "server-only";
import type { Types } from "mongoose";
import { cookies } from "next/headers";
import {
  createTrustedToken,
  hashTrustedTokenId,
  verifyTrustedToken,
} from "@/lib/auth/trusted-token";
import { connectToDatabase } from "@/lib/db/mongodb";
import { TrustedDeviceModel } from "@/lib/db/models/trusted-device.model";

const LEGACY_COOKIE_NAME = "paynix_trusted_email";

function trustedCookieName() {
  return process.env.NODE_ENV === "production"
    ? "__Host-paynix_trusted_device"
    : "paynix_trusted_device";
}

function clearTrustedCookies(cookieStore: Awaited<ReturnType<typeof cookies>>) {
  const options = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict" as const,
    path: "/",
    maxAge: 0,
  };
  cookieStore.set(trustedCookieName(), "", options);
  cookieStore.set(LEGACY_COOKIE_NAME, "", options);
}

// Short-lived, server-revocable trusted-device token. A valid cookie only skips the OTP send step;
// sensitive account changes still require normal authentication.
export async function setTrustedEmail(user: { _id: Types.ObjectId | string; email: string }) {
  await connectToDatabase();
  const { token, payload } = createTrustedToken(user.email);
  await TrustedDeviceModel.create({
    userId: user._id,
    email: payload.email,
    tokenHash: hashTrustedTokenId(payload.jti),
    expiresAt: new Date(payload.exp * 1000),
    revokedAt: null,
  });

  const cookieStore = await cookies();
  cookieStore.set(trustedCookieName(), token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    expires: new Date(payload.exp * 1000),
  });
}

export async function revokeTrustedEmailOnAccountSwitch(nextUserId: Types.ObjectId | string) {
  const cookieStore = await cookies();
  const raw = cookieStore.get(trustedCookieName())?.value;
  if (!raw) return;

  const payload = verifyTrustedToken(raw);
  if (!payload) {
    clearTrustedCookies(cookieStore);
    return;
  }

  await connectToDatabase();
  const tokenHash = hashTrustedTokenId(payload.jti);
  const record = await TrustedDeviceModel.findOne({
    tokenHash,
    revokedAt: null,
    expiresAt: { $gt: new Date() },
  }).select("userId");

  if (record && String(record.userId) === String(nextUserId)) return;
  if (record) {
    await TrustedDeviceModel.updateOne(
      { tokenHash, revokedAt: null },
      { $set: { revokedAt: new Date(), expiresAt: new Date() } },
    );
  }
  clearTrustedCookies(cookieStore);
}

export async function getTrustedEmail() {
  const cookieStore = await cookies();
  const raw = cookieStore.get(trustedCookieName())?.value;
  const payload = verifyTrustedToken(raw);
  if (!payload) return null;

  await connectToDatabase();
  const record = await TrustedDeviceModel.findOne({
    tokenHash: hashTrustedTokenId(payload.jti),
    email: payload.email,
    revokedAt: null,
    expiresAt: { $gt: new Date() },
  }).select("userId email");
  if (!record) return null;
  return { email: record.email, userId: record.userId };
}

export async function clearTrustedEmail() {
  const cookieStore = await cookies();
  const raw = cookieStore.get(trustedCookieName())?.value;
  try {
    const payload = verifyTrustedToken(raw);
    if (payload) {
      await connectToDatabase();
      await TrustedDeviceModel.updateOne(
        { tokenHash: hashTrustedTokenId(payload.jti), revokedAt: null },
        { $set: { revokedAt: new Date(), expiresAt: new Date() } },
      );
    }
  } finally {
    clearTrustedCookies(cookieStore);
  }
}
