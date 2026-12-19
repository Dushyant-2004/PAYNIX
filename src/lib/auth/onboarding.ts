import "server-only";
import type { AuthenticatedUser } from "@/lib/auth/session";

export type OnboardingStage = "wallet" | "welcome" | "complete";

export function getOnboardingStage(
  user: Pick<AuthenticatedUser, "walletVerified" | "onboardingCompletedAt">,
): OnboardingStage {
  if (!user.walletVerified) return "wallet";
  if (!user.onboardingCompletedAt) return "welcome";
  return "complete";
}

export function pathForStage(stage: OnboardingStage) {
  if (stage === "wallet") return "/onboarding/wallet";
  if (stage === "welcome") return "/welcome";
  return "/dashboard";
}

export function getLandingProfile(
  user: Pick<AuthenticatedUser, "name" | "walletVerified" | "onboardingCompletedAt"> | null,
) {
  return user && getOnboardingStage(user) === "complete" ? { name: user.name } : null;
}
