import { NextResponse } from "next/server";
import { ApiError } from "@/lib/api/api-error";
import { apiHandler } from "@/lib/api/api-handler";
import { readJsonBody } from "@/lib/api/request";
import { OTP_MAX_ATTEMPTS, otpMatches } from "@/lib/auth/otp";
import { clearPendingGoogleIdentity, getPendingGoogleIdentity } from "@/lib/auth/google-pending";
import { createSession } from "@/lib/auth/session";
import { setTrustedEmail } from "@/lib/auth/trusted";
import { findOrCreateEmailUser, resolveGoogleUser } from "@/lib/auth/users";
import { connectToDatabase } from "@/lib/db/mongodb";
import { OtpModel } from "@/lib/db/models/otp.model";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { requireSameOrigin } from "@/lib/security/request";
import { otpVerifySchema } from "@/lib/validation/schemas";

export const runtime = "nodejs";

export function POST(request: Request) {
  return apiHandler(async () => {
    requireSameOrigin(request);
    const parsed = otpVerifySchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      await enforceRateLimit(request, "otp-verify", 12);
      throw new ApiError(400, "Enter the 6-digit code from your email.", "VALIDATION_ERROR");
    }
    const { email, code } = parsed.data;
    await enforceRateLimit(request, "otp-verify", 12, 60_000, email);

    await connectToDatabase();
    const now = new Date();

    // Atomically reserve one attempt before comparing the code so concurrent guesses cannot
    // exceed OTP_MAX_ATTEMPTS or race past the limit.
    const otp = await OtpModel.findOneAndUpdate(
      {
        email,
        consumedAt: null,
        expiresAt: { $gt: now },
        attempts: { $lt: OTP_MAX_ATTEMPTS },
      },
      { $inc: { attempts: 1 } },
      { sort: { createdAt: -1, _id: -1 }, new: true },
    );

    if (!otp) {
      const active = await OtpModel.findOne({
        email,
        consumedAt: null,
        expiresAt: { $gt: now },
      })
        .sort({ createdAt: -1, _id: -1 })
        .select("attempts");
      if (active) {
        throw new ApiError(429, "Too many attempts. Request a new code.", "OTP_LOCKED");
      }
      throw new ApiError(400, "Your code expired or wasn't found. Request a new one.", "OTP_EXPIRED");
    }

    if (!otpMatches(email, code, otp.codeHash)) {
      throw new ApiError(401, "That code didn't work. Check your inbox and try again.", "INVALID_OTP");
    }

    // Consume atomically: only one concurrent request with the correct code can win.
    const consumed = await OtpModel.findOneAndUpdate(
      { _id: otp._id, consumedAt: null, expiresAt: { $gt: new Date() } },
      { $set: { consumedAt: new Date() } },
      { new: true },
    );
    if (!consumed) {
      throw new ApiError(
        400,
        "This code was already used or expired. Request a new one.",
        "OTP_USED",
      );
    }

    const pendingGoogle = await getPendingGoogleIdentity();
    let user;
    if (pendingGoogle?.email === email) {
      // OTP verification proves ownership of the pending Google email, so linking is safe.
      const result = await resolveGoogleUser(pendingGoogle, { emailOwnershipVerified: true });
      if (result.error) {
        await clearPendingGoogleIdentity();
        throw new ApiError(
          409,
          "This Google account can't be linked to that PAYNIX account. Sign in another way or contact support.",
          "GOOGLE_CONFLICT",
        );
      }
      user = result.user;
    } else {
      user = await findOrCreateEmailUser(email);
    }
    if (pendingGoogle) await clearPendingGoogleIdentity();
    await createSession(user._id);
    await setTrustedEmail(user);
    return NextResponse.json({
      user: { id: user._id.toString(), name: user.name, email: user.email },
    });
  });
}
