import { NextResponse } from "next/server";
import { ApiError } from "@/lib/api/api-error";
import { apiHandler } from "@/lib/api/api-handler";
import { requireAuthenticatedUser } from "@/lib/auth/authorization";
import { connectToDatabase } from "@/lib/db/mongodb";
import { UserModel } from "@/lib/db/models/user.model";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { requireSameOrigin } from "@/lib/security/request";

export const runtime = "nodejs";

export function POST(request: Request) {
  return apiHandler(async () => {
    requireSameOrigin(request);
    await enforceRateLimit(request, "onboarding-complete", 10);

    const user = await requireAuthenticatedUser();
    if (!user.walletVerified) {
      throw new ApiError(403, "Verify a wallet before finishing onboarding.", "WALLET_REQUIRED");
    }

    await connectToDatabase();
    const completedAt = user.onboardingCompletedAt ?? new Date();
    if (!user.onboardingCompletedAt) {
      await UserModel.updateOne(
        { _id: user._id, walletVerified: true, onboardingCompletedAt: null },
        { $set: { onboardingCompletedAt: completedAt } },
      );
    }

    return NextResponse.json({
      onboarding: { completed: true, completedAt: completedAt.toISOString() },
    });
  });
}
