import { redirect } from "next/navigation";
import { WelcomePanel } from "@/components/wallet/welcome-panel";
import { getOnboardingStage, pathForStage } from "@/lib/auth/onboarding";
import { getAuthenticatedUser } from "@/lib/auth/session";

export const metadata = { title: "Welcome" };
export const runtime = "nodejs";

export default async function WelcomePage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login");

  const stage = getOnboardingStage(user);
  if (stage !== "welcome") redirect(pathForStage(stage));

  return (
    <WelcomePanel
      name={user.name}
      email={user.email}
      walletAddress={user.walletAddress ?? ""}
      provider={user.walletProvider ?? "MetaMask"}
      chainId={user.walletChainId ?? 97}
      verifiedAt={user.walletVerifiedAt ? new Date(user.walletVerifiedAt).toISOString() : ""}
    />
  );
}
