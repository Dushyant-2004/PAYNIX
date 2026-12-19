import { NextResponse } from "next/server";
import { clearPendingGoogleIdentity } from "@/lib/auth/google-pending";

export const runtime = "nodejs";

export async function GET(request: Request) {
  await clearPendingGoogleIdentity();
  return NextResponse.redirect(new URL("/login", request.url));
}
