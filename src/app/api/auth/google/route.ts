import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { ApiError } from "@/lib/api/api-error";
import {
  createGoogleOAuthFlow,
  getGoogleOidcConfig,
  hashGoogleOAuthFlowValue,
  serializeGoogleOAuthFlow,
} from "@/lib/auth/google-oidc";
import { connectToDatabase } from "@/lib/db/mongodb";
import { GoogleOAuthFlowModel } from "@/lib/db/models/google-oauth-flow.model";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { getRateLimitClientId } from "@/lib/security/rate-limit-client";
import { getEnvironment } from "@/lib/validation/env";

export const runtime = "nodejs";

const OAUTH_FLOW_COOKIE = "paynix_oauth_flow";

export async function GET(request: Request) {
  try {
    await enforceRateLimit(
      request,
      "google-start",
      20,
      60_000,
      await getRateLimitClientId(),
      { skipUnknownIp: process.env.NODE_ENV !== "production" },
    );
  } catch (error) {
    if (error instanceof ApiError && error.code === "RATE_LIMITED") {
      return NextResponse.redirect(new URL("/login?error=rate_limited", request.url));
    }
    throw error;
  }
  const env = getEnvironment();
  const origin = env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    return NextResponse.redirect(new URL("/login?error=google_not_configured", origin));
  }

  const flow = createGoogleOAuthFlow();
  await connectToDatabase();
  await GoogleOAuthFlowModel.create({
    stateHash: hashGoogleOAuthFlowValue(flow.state),
    nonceHash: hashGoogleOAuthFlowValue(flow.nonce),
    expiresAt: new Date(flow.expiresAt),
  });
  const cookieStore = await cookies();
  cookieStore.set(OAUTH_FLOW_COOKIE, serializeGoogleOAuthFlow(flow), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });

  const { redirectUri, clientId } = getGoogleOidcConfig(origin);
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", flow.state);
  url.searchParams.set("nonce", flow.nonce);
  url.searchParams.set("code_challenge", flow.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("prompt", "select_account");
  return NextResponse.redirect(url);
}
