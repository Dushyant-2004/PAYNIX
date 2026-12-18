import { NextResponse } from "next/server";
import { ApiError } from "@/lib/api/api-error";
import { apiHandler } from "@/lib/api/api-handler";
import { readJsonBody } from "@/lib/api/request";
import { generateOtpCode, hashOtpCode, OTP_RESEND_COOLDOWN_MS, OTP_TTL_MS } from "@/lib/auth/otp";
import { createSession } from "@/lib/auth/session";
import { getTrustedEmail } from "@/lib/auth/trusted";
import { connectToDatabase } from "@/lib/db/mongodb";
import { OtpModel } from "@/lib/db/models/otp.model";
import { UserModel } from "@/lib/db/models/user.model";
import { sendOtpEmail } from "@/lib/mail/smtp";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { requireSameOrigin } from "@/lib/security/request";
import { otpSendSchema } from "@/lib/validation/schemas";

export const runtime = "nodejs";

export function POST(request: Request) {
  return apiHandler(async () => {
    requireSameOrigin(request);
    enforceRateLimit(request, "otp-send", 5);

    const parsed = otpSendSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      throw new ApiError(400, "Enter a valid email address.", "VALIDATION_ERROR");
    }
    const { email } = parsed.data;

    await connectToDatabase();

    // A browser that already verified this email skips the OTP step.
    if ((await getTrustedEmail()) === email) {
      const user = await UserModel.findOne({ email });
      if (user) {
        await createSession(user._id);
        return NextResponse.json({
          verified: true,
          user: { id: user._id.toString(), name: user.name, email: user.email },
        });
      }
    }

    const recent = await OtpModel.findOne({
      email,
      consumedAt: null,
      createdAt: { $gt: new Date(Date.now() - OTP_RESEND_COOLDOWN_MS) },
    }).sort({ createdAt: -1 });
    if (recent) {
      throw new ApiError(429, "Please wait a moment before requesting another code.", "OTP_COOLDOWN");
    }

    const code = generateOtpCode();
    await OtpModel.updateMany(
      { email, consumedAt: null },
      { $set: { consumedAt: new Date() } },
    );
    const otp = await OtpModel.create({
      email,
      codeHash: hashOtpCode(email, code),
      expiresAt: new Date(Date.now() + OTP_TTL_MS),
    });

    try {
      await sendOtpEmail(email, code);
    } catch (error) {
      await OtpModel.deleteOne({ _id: otp._id });
      if (error instanceof ApiError) throw error;
      throw new ApiError(502, "Couldn't send the email. Please try again.", "EMAIL_SEND_FAILED");
    }

    return NextResponse.json({ sent: true });
  });
}
