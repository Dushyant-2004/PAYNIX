import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { ApiError } from "@/lib/api/api-error";
import {
  GoogleIdTokenError,
  getGoogleOidcConfig,
  hashGoogleOAuthFlowValue,
  parseGoogleOAuthFlow,
  safeEqualString,
  verifyGoogleIdToken,
} from "@/lib/auth/google-oidc";
import { createSession, getAuthenticatedUser } from "@/lib/auth/session";
import { setPendingGoogleIdentity } from "@/lib/auth/google-pending";
import { resolveGoogleUser } from "@/lib/auth/users";
import { getOnboardingStage, pathForStage } from "@/lib/auth/onboarding";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { getRateLimitClientId } from "@/lib/security/rate-limit-client";
import { getEnvironment } from "@/lib/validation/env";
import { connectToDatabase } from "@/lib/db/mongodb";
import { consumeGoogleOAuthFlow } from "@/lib/db/models/google-oauth-flow.model";

export const runtime = "nodejs";

const OAUTH_FLOW_COOKIE = "paynix_oauth_flow";

function clearOAuthFlowCookie(cookieStore: Awaited<ReturnType<typeof cookies>>) {
  cookieStore.set(OAUTH_FLOW_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export async function GET(request: Request) {
  try {
    await enforceRateLimit(
      request,
      "google-callback",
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
  const fail = (reason: string) => NextResponse.redirect(new URL(`/login?error=${reason}`, origin));

  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return fail("google_not_configured");

  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const cookieStore = await cookies();
  const flow = parseGoogleOAuthFlow(cookieStore.get(OAUTH_FLOW_COOKIE)?.value);
  clearOAuthFlowCookie(cookieStore);

  if (!flow || !state || !safeEqualString(state, flow.state)) return fail("google_state");
  if (url.searchParams.get("error") || !code) return fail("google_denied");

  await connectToDatabase();
  const consumedFlow = await consumeGoogleOAuthFlow(
    hashGoogleOAuthFlowValue(flow.state),
    hashGoogleOAuthFlowValue(flow.nonce),
  );
  if (!consumedFlow) return fail("google_state");

  const { clientId, clientSecret, redirectUri } = getGoogleOidcConfig(origin);
  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
        code_verifier: flow.codeVerifier,
      }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!tokenResponse.ok) return fail("google_failed");
    const tokenBody = (await tokenResponse.json()) as { id_token?: string };
    if (!tokenBody.id_token) return fail("google_failed");

    const claims = await verifyGoogleIdToken({
      idToken: tokenBody.id_token,
      clientId,
      expectedNonce: flow.nonce,
    });

    const authenticated = await getAuthenticatedUser();
    if (authenticated) {
      const result = await resolveGoogleUser(claims, {
        authenticatedUserId: authenticated._id,
      });
      if (result.error) return fail(result.error);
      await createSession(result.user._id);
      return NextResponse.redirect(
        new URL(pathForStage(getOnboardingStage(result.user)), origin),
      );
    }

    // Unauthenticated Google sign-in always confirms mailbox control through OTP before
    // creating or linking an account. The signed cookie carries only the verified Google
    // identity until the OTP route consumes it.
    await setPendingGoogleIdentity(claims);
    return NextResponse.redirect(new URL("/login?google=verify", origin));
  } catch (error) {
    if (error instanceof GoogleIdTokenError) {
      if (error.reason === "email_unverified") return fail("google_email_unverified");
      if (error.reason === "nonce" || error.reason === "expired") return fail("google_state");
    }
    return fail("google_failed");
  }
}
