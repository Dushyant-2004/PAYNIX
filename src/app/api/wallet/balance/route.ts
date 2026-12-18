import { NextResponse } from "next/server";
import { createPublicClient, fallback, formatEther, getAddress, http } from "viem";
import { bscTestnet } from "viem/chains";
import { ApiError } from "@/lib/api/api-error";
import { apiHandler } from "@/lib/api/api-handler";
import { requireOnboardedUser } from "@/lib/auth/authorization";
import { WALLET_CHAIN_ID } from "@/lib/auth/wallet";

export const runtime = "nodejs";

const client = createPublicClient({
  chain: bscTestnet,
  transport: fallback([
    http(undefined, { timeout: 8_000 }),
    http("https://bsc-testnet-rpc.publicnode.com", { timeout: 8_000 }),
  ]),
});

function formatBalance(wei: bigint) {
  const value = formatEther(wei);
  const [whole, fraction] = value.split(".");
  const trimmed = fraction?.replace(/0+$/, "");
  return trimmed ? `${whole}.${trimmed}` : (whole ?? "0");
}

export function GET() {
  return apiHandler(async () => {
    const user = await requireOnboardedUser();
    if (!user.walletAddress) {
      throw new ApiError(409, "Verify a wallet before loading its balance.", "WALLET_REQUIRED");
    }

    let wei: bigint;
    try {
      wei = await client.getBalance({ address: getAddress(user.walletAddress) });
    } catch {
      throw new ApiError(
        502,
        "Couldn't load the live wallet balance. Try again shortly.",
        "BALANCE_UNAVAILABLE",
      );
    }

    return NextResponse.json({
      balance: {
        address: getAddress(user.walletAddress),
        wei: wei.toString(),
        formatted: formatBalance(wei),
        symbol: bscTestnet.nativeCurrency.symbol,
        chainId: WALLET_CHAIN_ID,
      },
    });
  });
}
