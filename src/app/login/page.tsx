import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/login-form";
import { getAuthenticatedUser } from "@/lib/auth/session";

export const metadata = { title: "Sign in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  if (await getAuthenticatedUser()) redirect("/dashboard");
  const { error } = await searchParams;
  return <LoginForm errorReason={typeof error === "string" ? error : ""} />;
}
