import { DataWorkspace } from "@/components/dashboard/data-workspace";
import { getAuthenticatedUser } from "@/lib/auth/session";

export default async function PayrollPage() {
  const user = await getAuthenticatedUser();
  const verifiedAt = user?.walletVerifiedAt
    ? new Date(user.walletVerifiedAt).toISOString()
    : "";
  return (
    <DataWorkspace
      section="payroll"
      wallet={{
        address: user?.walletAddress ?? "",
        provider: user?.walletProvider ?? "MetaMask",
        chainId: user?.walletChainId ?? 97,
        verifiedAt,
      }}
    />
  );
}
