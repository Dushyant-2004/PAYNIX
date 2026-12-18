import { NextResponse } from "next/server";
import { apiHandler } from "@/lib/api/api-handler";
import { revokeCurrentSession } from "@/lib/auth/session";
import { clearTrustedEmail } from "@/lib/auth/trusted";
import { requireSameOrigin } from "@/lib/security/request";

export function POST(request: Request) {
  return apiHandler(async () => {
    requireSameOrigin(request);
    try {
      await revokeCurrentSession();
    } finally {
      await clearTrustedEmail();
    }
    return NextResponse.json({ success: true });
  });
}
