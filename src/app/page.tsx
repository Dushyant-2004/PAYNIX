import { LandingPage } from "@/components/marketing/landing-page";
import { getLandingProfile } from "@/lib/auth/onboarding";
import { getAuthenticatedUser } from "@/lib/auth/session";

export const runtime = "nodejs";

export default async function Home() {
  const profile = getLandingProfile(await getAuthenticatedUser());
  return <LandingPage profile={profile} />;
}
