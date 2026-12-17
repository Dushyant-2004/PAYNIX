import { NextResponse } from "next/server";
import { ApiError } from "@/lib/api/api-error";
import { apiHandler } from "@/lib/api/api-handler";
import { readJsonBody } from "@/lib/api/request";
import { requireAuthenticatedUser } from "@/lib/auth/authorization";
import { connectToDatabase } from "@/lib/db/mongodb";
import { UserModel } from "@/lib/db/models/user.model";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { requireSameOrigin } from "@/lib/security/request";
import { settingsPatchSchema } from "@/lib/validation/schemas";

export const runtime = "nodejs";

export function GET() {
  return apiHandler(async () => {
    const user = await requireAuthenticatedUser();
    return NextResponse.json({
      settings: { name: user.name, email: user.email },
    });
  });
}

export function PATCH(request: Request) {
  return apiHandler(async () => {
    requireSameOrigin(request);
    enforceRateLimit(request, "settings-update", 20);
    const user = await requireAuthenticatedUser();
    const parsed = settingsPatchSchema.safeParse(await readJsonBody(request));
    if (!parsed.success || !parsed.data.name) {
      throw new ApiError(400, "Provide a valid profile name.", "VALIDATION_ERROR");
    }

    await connectToDatabase();
    const updatedUser = await UserModel.findByIdAndUpdate(
      user._id,
      { $set: { name: parsed.data.name } },
      { new: true, runValidators: true },
    ).select("_id name email");
    if (!updatedUser) {
      throw new ApiError(401, "Please sign in again.", "UNAUTHENTICATED");
    }

    return NextResponse.json({
      settings: {
        id: updatedUser._id.toString(),
        name: updatedUser.name,
        email: updatedUser.email,
      },
    });
  });
}
