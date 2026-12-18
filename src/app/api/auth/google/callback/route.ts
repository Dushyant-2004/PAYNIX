import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createSession } from "@/lib/auth/session";
import { findOrCreateEmailUser } from "@/lib/auth/users";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { getEnvironment } from "@/lib/validation/env";

export const runtime = "nodejs";

const OAUTH_STATE_COOKIE = "paynix_oauth_state";

type GoogleProfile = {
  email?: string;
  email_verified?: boolean;
  name?: string;
};

export async function GET(request: Request) {
  try {
    enforceRateLimit(request, "google-callback", 20);
  } catch {
    return NextResponse.redirect(new URL("/login?error=rate_limited", request.url));
  }
  const env = getEnvironment();
  const origin = env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;
  const fail = (reason: string) => NextResponse.redirect(new URL(`/login?error=${reason}`, origin));

  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return fail("google_not_configured");

  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const cookieStore = await cookies();
  const expectedState = cookieStore.get(OAUTH_STATE_COOKIE)?.value;
  cookieStore.set(OAUTH_STATE_COOKIE, "", { path: "/", maxAge: 0 });

  if (url.searchParams.get("error") || !code) return fail("google_denied");
  if (!state || !expectedState || state !== expectedState) return fail("google_state");

  const redirectUri = env.GOOGLE_REDIRECT_URI || `${origin}/api/auth/google/callback`;
  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });
    if (!tokenResponse.ok) return fail("google_failed");
    const tokenBody = (await tokenResponse.json()) as { access_token?: string };
    if (!tokenBody.access_token) return fail("google_failed");

    const profileResponse = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${tokenBody.access_token}` },
    });
    if (!profileResponse.ok) return fail("google_failed");
    const profile = (await profileResponse.json()) as GoogleProfile;
    if (!profile.email || profile.email_verified === false) return fail("google_email_unverified");

    const email = profile.email.trim().toLowerCase();
    const user = await findOrCreateEmailUser(email, profile.name);
    await createSession(user._id);
    return NextResponse.redirect(new URL("/onboarding/wallet", origin));
  } catch {
    return fail("google_failed");
  }
}
