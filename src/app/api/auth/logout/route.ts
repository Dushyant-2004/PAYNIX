import { NextResponse } from "next/server";
import { apiHandler } from "@/lib/api/api-handler";
import { revokeCurrentSession } from "@/lib/auth/session";
import { requireSameOrigin } from "@/lib/security/request";

export function POST(request: Request) {
  return apiHandler(async () => {
    requireSameOrigin(request);
    await revokeCurrentSession();
    return NextResponse.json({ success: true });
  });
}
