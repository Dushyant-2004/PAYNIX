import { ApiError } from "@/lib/api/api-error";
import { apiHandler } from "@/lib/api/api-handler";

export const runtime = "nodejs";

// Public password registration is disabled. Accounts are created through verified email OTP or Google OAuth.
export function POST() {
  return apiHandler(async () => {
    throw new ApiError(
      410,
      "Password registration is no longer available. Sign in with an email code or Google to create an account.",
      "REGISTRATION_DISABLED",
    );
  });
}
