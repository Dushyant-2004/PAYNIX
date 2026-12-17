import { NextResponse } from "next/server";
import { apiHandler } from "@/lib/api/api-handler";
import { getAuthenticatedUser } from "@/lib/auth/session";

export const runtime = "nodejs";

export function GET() {
  return apiHandler(async () => {
    const user = await getAuthenticatedUser();
    return NextResponse.json({
      user: user
        ? { id: user._id.toString(), name: user.name, email: user.email }
        : null,
    });
  });
}
