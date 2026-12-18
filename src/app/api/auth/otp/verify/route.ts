import { NextResponse } from "next/server";
import { ApiError } from "@/lib/api/api-error";
import { apiHandler } from "@/lib/api/api-handler";
import { readJsonBody } from "@/lib/api/request";
import { OTP_MAX_ATTEMPTS, otpMatches } from "@/lib/auth/otp";
import { createSession } from "@/lib/auth/session";
import { setTrustedEmail } from "@/lib/auth/trusted";
import { findOrCreateEmailUser } from "@/lib/auth/users";
import { connectToDatabase } from "@/lib/db/mongodb";
import { OtpModel } from "@/lib/db/models/otp.model";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { requireSameOrigin } from "@/lib/security/request";
import { otpVerifySchema } from "@/lib/validation/schemas";

export const runtime = "nodejs";

export function POST(request: Request) {
  return apiHandler(async () => {
    requireSameOrigin(request);
    enforceRateLimit(request, "otp-verify", 12);

    const parsed = otpVerifySchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      throw new ApiError(400, "Enter the 6-digit code from your email.", "VALIDATION_ERROR");
    }
    const { email, code } = parsed.data;

    await connectToDatabase();
    const otp = await OtpModel.findOne({
      email,
      consumedAt: null,
      expiresAt: { $gt: new Date() },
    }).sort({ createdAt: -1 });

    if (!otp) {
      throw new ApiError(400, "Your code expired or wasn't found. Request a new one.", "OTP_EXPIRED");
    }
    if (otp.attempts >= OTP_MAX_ATTEMPTS) {
      throw new ApiError(429, "Too many attempts. Request a new code.", "OTP_LOCKED");
    }
    if (!otpMatches(email, code, otp.codeHash)) {
      await OtpModel.updateOne({ _id: otp._id }, { $inc: { attempts: 1 } });
      throw new ApiError(401, "That code didn't work. Check your inbox and try again.", "INVALID_OTP");
    }

    otp.consumedAt = new Date();
    await otp.save();

    const user = await findOrCreateEmailUser(email);
    await createSession(user._id);
    await setTrustedEmail(email);
    return NextResponse.json({
      user: { id: user._id.toString(), name: user.name, email: user.email },
    });
  });
}
