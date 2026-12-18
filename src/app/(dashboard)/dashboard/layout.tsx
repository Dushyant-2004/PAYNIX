import { redirect } from "next/navigation";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { getOnboardingStage, pathForStage } from "@/lib/auth/onboarding";
import { getAuthenticatedUser } from "@/lib/auth/session";

export const runtime = "nodejs";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login");

  const stage = getOnboardingStage(user);
  if (stage !== "complete") redirect(pathForStage(stage));

  return (
    <DashboardShell
      user={{
        name: user.name,
        email: user.email,
        walletAddress: user.walletAddress ?? null,
      }}
    >
      {children}
    </DashboardShell>
  );
}
