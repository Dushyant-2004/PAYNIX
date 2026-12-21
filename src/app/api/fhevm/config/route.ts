import { NextResponse } from "next/server";
import { apiHandler } from "@/lib/api/api-handler";
import { requireOnboardedUser } from "@/lib/auth/authorization";
import { getFhevmServerConfig } from "@/lib/fhevm/server";
import { enforceRateLimit } from "@/lib/security/rate-limit";

export const runtime = "nodejs";

export function GET(request: Request) {
  return apiHandler(async () => {
    const user = await requireOnboardedUser();
    await enforceRateLimit(request, "fhevm-config", 30, 60_000, user._id.toString());
    const config = getFhevmServerConfig();
    return NextResponse.json(
      {
        chainId: config.chainId,
        contractAddress: config.contractAddress,
        rpcUrl: config.rpcUrl,
        keyVerificationRpcUrl: config.keyVerificationRpcUrl,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  });
}
