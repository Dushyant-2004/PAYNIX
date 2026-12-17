import { DashboardOverview } from "@/components/dashboard/overview";
import { getAuthenticatedUser } from "@/lib/auth/session";

export default async function DashboardPage() {
  const user = await getAuthenticatedUser();
  return <DashboardOverview name={user?.name ?? "there"} />;
}
