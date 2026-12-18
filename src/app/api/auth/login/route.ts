import { NextResponse } from "next/server";
import { ApiError } from "@/lib/api/api-error";
import { apiHandler } from "@/lib/api/api-handler";
import { readJsonBody } from "@/lib/api/request";
import { verifyPassword } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { connectToDatabase } from "@/lib/db/mongodb";
import { UserModel } from "@/lib/db/models/user.model";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { requireSameOrigin } from "@/lib/security/request";
import { loginSchema } from "@/lib/validation/schemas";

export const runtime = "nodejs";

export function POST(request: Request) {
  return apiHandler(async () => {
    requireSameOrigin(request);
    enforceRateLimit(request, "login", 8);
    const parsed = loginSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      throw new ApiError(400, "Enter a valid email and password.", "VALIDATION_ERROR");
    }

    await connectToDatabase();
    const user = await UserModel.findOne({ email: parsed.data.email }).select("+passwordHash");
    if (
      !user ||
      !user.passwordHash ||
      !(await verifyPassword(parsed.data.password, user.passwordHash))
    ) {
      throw new ApiError(401, "Email or password is incorrect.", "INVALID_CREDENTIALS");
    }

    await createSession(user._id);
    return NextResponse.json({
      user: { id: user._id.toString(), name: user.name, email: user.email },
    });
  });
}
