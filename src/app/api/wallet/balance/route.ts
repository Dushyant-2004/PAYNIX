import { NextResponse } from "next/server";
import { createPublicClient, fallback, formatEther, getAddress, http } from "viem";
import { bscTestnet } from "viem/chains";
import { ApiError } from "@/lib/api/api-error";
import { apiHandler } from "@/lib/api/api-handler";
import { requireOnboardedUser } from "@/lib/auth/authorization";
import { WALLET_CHAIN_ID } from "@/lib/auth/wallet";
import { enforceRateLimit } from "@/lib/security/rate-limit";

export const runtime = "nodejs";

const RPC_TIMEOUT_MS = 6_000;
const BALANCE_CACHE_TTL_MS = 15_000;
const MAX_CACHE_ENTRIES = 1_000;

const client = createPublicClient({
  chain: bscTestnet,
  transport: fallback(
    [
      http(undefined, { timeout: RPC_TIMEOUT_MS }),
      http("https://bsc-testnet-rpc.publicnode.com", { timeout: RPC_TIMEOUT_MS }),
    ],
    { retryCount: 0 },
  ),
});

const balanceCache = new Map<string, { wei: bigint; expiresAt: number }>();

function formatBalance(wei: bigint) {
  const value = formatEther(wei);
  const [whole, fraction] = value.split(".");
  const trimmed = fraction?.replace(/0+$/, "");
  return trimmed ? `${whole}.${trimmed}` : (whole ?? "0");
}

function readCachedBalance(address: string, now: number) {
  const entry = balanceCache.get(address);
  if (!entry) return null;
  if (entry.expiresAt <= now) {
    balanceCache.delete(address);
    return null;
  }
  return entry.wei;
}

function writeCachedBalance(address: string, wei: bigint, now: number) {
  if (balanceCache.size >= MAX_CACHE_ENTRIES) {
    for (const [key, entry] of balanceCache) {
      if (entry.expiresAt <= now) balanceCache.delete(key);
    }
    if (balanceCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = balanceCache.keys().next().value;
      if (oldestKey) balanceCache.delete(oldestKey);
    }
  }
  balanceCache.set(address, { wei, expiresAt: now + BALANCE_CACHE_TTL_MS });
}

export function GET(request: Request) {
  return apiHandler(async () => {
    const user = await requireOnboardedUser();
    await enforceRateLimit(request, "wallet-balance", 30, 60_000, user._id.toString());
    if (!user.walletAddress) {
      throw new ApiError(409, "Verify a wallet before loading its balance.", "WALLET_REQUIRED");
    }

    let address: `0x${string}`;
    try {
      address = getAddress(user.walletAddress);
    } catch {
      throw new ApiError(409, "The verified wallet address is invalid.", "WALLET_REQUIRED");
    }

    const now = Date.now();
    let wei = readCachedBalance(address.toLowerCase(), now);
    if (wei === null) {
      try {
        wei = await client.getBalance({ address });
      } catch {
        throw new ApiError(
          502,
          "Couldn't load the live wallet balance. Try again shortly.",
          "BALANCE_UNAVAILABLE",
        );
      }
      writeCachedBalance(address.toLowerCase(), wei, now);
    }

    return NextResponse.json({
      balance: {
        address,
        wei: wei.toString(),
        formatted: formatBalance(wei),
        symbol: bscTestnet.nativeCurrency.symbol,
        chainId: WALLET_CHAIN_ID,
      },
    });
  });
}
