import { DataWorkspace } from "@/components/dashboard/data-workspace";
import { getAuthenticatedUser } from "@/lib/auth/session";

export default async function WalletPage() {
  const user = await getAuthenticatedUser();
  const verifiedAt = user?.walletVerifiedAt
    ? new Date(user.walletVerifiedAt).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      })
    : "";

  return (
    <DataWorkspace
      section="wallet"
      wallet={{
        address: user?.walletAddress ?? "",
        provider: user?.walletProvider ?? "MetaMask",
        chainId: user?.walletChainId ?? 97,
        verifiedAt,
      }}
    />
  );
}
