import { ApiError } from "@/lib/api/api-error";
import { getAuthenticatedUser } from "@/lib/auth/session";

export async function requireAuthenticatedUser() {
  const user = await getAuthenticatedUser();
  if (!user) throw new ApiError(401, "Please sign in to continue.", "UNAUTHENTICATED");
  return user;
}
