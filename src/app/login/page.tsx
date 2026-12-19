import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/login-form";
import { getPendingGoogleIdentity } from "@/lib/auth/google-pending";
import { getOnboardingStage, pathForStage } from "@/lib/auth/onboarding";
import { getAuthenticatedUser } from "@/lib/auth/session";

export const metadata = { title: "Sign in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await getAuthenticatedUser();
  if (user) redirect(pathForStage(getOnboardingStage(user)));
  const pendingGoogle = await getPendingGoogleIdentity();
  const { error } = await searchParams;
  return (
    <LoginForm
      errorReason={typeof error === "string" ? error : ""}
      pendingGoogle={
        pendingGoogle
          ? { name: pendingGoogle.name ?? "", email: pendingGoogle.email }
          : null
      }
    />
  );
}
