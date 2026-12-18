import { redirect } from "next/navigation";
import { WalletOnboarding } from "@/components/wallet/wallet-onboarding";
import { getOnboardingStage, pathForStage } from "@/lib/auth/onboarding";
import { getAuthenticatedUser } from "@/lib/auth/session";

export const metadata = { title: "Connect wallet" };
export const runtime = "nodejs";

export default async function WalletOnboardingPage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login");

  const stage = getOnboardingStage(user);
  if (stage !== "wallet") redirect(pathForStage(stage));

  return <WalletOnboarding name={user.name} />;
}
