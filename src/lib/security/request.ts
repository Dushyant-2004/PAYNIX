import { ApiError } from "@/lib/api/api-error";

export function requireSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) {
    throw new ApiError(403, "A same-origin request is required.", "INVALID_ORIGIN");
  }

  try {
    if (new URL(origin).origin !== new URL(request.url).origin) {
      throw new ApiError(403, "A same-origin request is required.", "INVALID_ORIGIN");
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(403, "A same-origin request is required.", "INVALID_ORIGIN");
  }
}
