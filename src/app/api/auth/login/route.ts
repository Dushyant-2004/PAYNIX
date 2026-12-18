import { NextResponse } from "next/server";
import { ApiError } from "@/lib/api/api-error";
import { apiHandler } from "@/lib/api/api-handler";
import { readJsonBody } from "@/lib/api/request";
import { DUMMY_PASSWORD_HASH, verifyPassword } from "@/lib/auth/password";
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
    const parsed = loginSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      await enforceRateLimit(request, "login", 8);
      throw new ApiError(400, "Enter a valid email and password.", "VALIDATION_ERROR");
    }
    const { email, password } = parsed.data;
    await enforceRateLimit(request, "login", 8, 60_000, email);

    await connectToDatabase();
    const user = await UserModel.findOne({ email }).select("+passwordHash");
    // Always perform one bcrypt comparison so unknown emails and passwordless accounts are not distinguishable by timing.
    const storedHash = user?.passwordHash ?? DUMMY_PASSWORD_HASH;
    const passwordMatches = await verifyPassword(password, storedHash);
    if (!user || !user.passwordHash || !passwordMatches || !user.emailVerified) {
      throw new ApiError(401, "Email or password is incorrect.", "INVALID_CREDENTIALS");
    }

    await createSession(user._id);
    return NextResponse.json({
      user: { id: user._id.toString(), name: user.name, email: user.email },
    });
  });
}
