import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { ApiError } from "@/lib/api/api-error";
import { apiHandler } from "@/lib/api/api-handler";
import { readJsonBody } from "@/lib/api/request";
import { requireAuthenticatedUser } from "@/lib/auth/authorization";
import {
  buildWalletMessage,
  hashWalletNonce,
  WALLET_CHAIN_ID,
  WALLET_IN_USE_MESSAGE,
  WALLET_NONCE_TTL_MS,
} from "@/lib/auth/wallet";
import { connectToDatabase } from "@/lib/db/mongodb";
import { UserModel } from "@/lib/db/models/user.model";
import { WalletNonceModel } from "@/lib/db/models/wallet-nonce.model";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { requireSameOrigin } from "@/lib/security/request";
import { getEnvironment } from "@/lib/validation/env";
import { walletNonceSchema } from "@/lib/validation/schemas";

export const runtime = "nodejs";

function requestDomain(request: Request) {
  const configured = getEnvironment().NEXT_PUBLIC_APP_URL;
  try {
    return new URL(configured || request.url).host;
  } catch {
    return new URL(request.url).host;
  }
}

export function POST(request: Request) {
  return apiHandler(async () => {
    requireSameOrigin(request);

    const user = await requireAuthenticatedUser();
    await enforceRateLimit(request, "wallet-nonce", 10, 60_000, user._id.toString());
    const parsed = walletNonceSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      throw new ApiError(400, "Provide a valid wallet address.", "VALIDATION_ERROR");
    }
    if (parsed.data.chainId !== WALLET_CHAIN_ID) {
      throw new ApiError(400, "Switch MetaMask to BNB Smart Chain Testnet.", "WRONG_CHAIN");
    }

    const address = parsed.data.address.toLowerCase();
    if (
      user.walletVerified &&
      user.walletAddress &&
      user.walletAddress.toLowerCase() !== address
    ) {
      throw new ApiError(
        409,
        "A verified wallet is already linked to this account.",
        "WALLET_LOCKED",
      );
    }

    await connectToDatabase();
    const walletOwnedByOtherAccount = await UserModel.exists({
      _id: { $ne: user._id },
      walletAddress: address,
    });
    if (walletOwnedByOtherAccount) {
      throw new ApiError(409, WALLET_IN_USE_MESSAGE, "WALLET_IN_USE");
    }
    await WalletNonceModel.deleteMany({ userId: user._id, consumedAt: null });

    const nonce = randomBytes(16).toString("hex");
    const issuedAt = new Date();
    const expiresAt = new Date(issuedAt.getTime() + WALLET_NONCE_TTL_MS);
    const domain = requestDomain(request);
    const message = buildWalletMessage({
      domain,
      address,
      chainId: WALLET_CHAIN_ID,
      nonce,
      issuedAt,
      expiresAt,
    });

    await WalletNonceModel.create({
      userId: user._id,
      address,
      chainId: WALLET_CHAIN_ID,
      domain,
      nonceHash: hashWalletNonce(nonce),
      issuedAt,
      expiresAt,
    });

    return NextResponse.json({
      nonce,
      message,
      domain,
      chainId: WALLET_CHAIN_ID,
      expiresAt: expiresAt.toISOString(),
    });
  });
}
