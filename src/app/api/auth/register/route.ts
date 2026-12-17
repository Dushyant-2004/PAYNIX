import { NextResponse } from "next/server";
import { apiHandler } from "@/lib/api/api-handler";
import { ApiError } from "@/lib/api/api-error";
import { isDuplicateKeyError, readJsonBody } from "@/lib/api/request";
import { createSession } from "@/lib/auth/session";
import { hashPassword } from "@/lib/auth/password";
import { connectToDatabase } from "@/lib/db/mongodb";
import { UserModel } from "@/lib/db/models/user.model";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { requireSameOrigin } from "@/lib/security/request";
import { registerSchema } from "@/lib/validation/schemas";

export const runtime = "nodejs";

export function POST(request: Request) {
  return apiHandler(async () => {
    requireSameOrigin(request);
    enforceRateLimit(request, "register", 5);
    const parsed = registerSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      throw new ApiError(400, "Check your name, email, and password.", "VALIDATION_ERROR");
    }

    await connectToDatabase();
    const { name, email, password } = parsed.data;
    try {
      const user = await UserModel.create({
        name,
        email,
        passwordHash: await hashPassword(password),
      });
      await createSession(user._id);
      return NextResponse.json(
        { user: { id: user._id.toString(), name: user.name, email: user.email } },
        { status: 201 },
      );
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new ApiError(409, "An account with this email already exists.", "EMAIL_IN_USE");
      }
      throw error;
    }
  });
}
