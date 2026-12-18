import { NextResponse } from "next/server";
import { getAddress, recoverMessageAddress } from "viem";
import { ApiError } from "@/lib/api/api-error";
import { apiHandler } from "@/lib/api/api-handler";
import { isDuplicateKeyError, readJsonBody } from "@/lib/api/request";
import { requireAuthenticatedUser } from "@/lib/auth/authorization";
import {
  buildWalletMessage,
  hashWalletNonce,
  WALLET_CHAIN_ID,
  WALLET_PROVIDER,
} from "@/lib/auth/wallet";
import { connectToDatabase } from "@/lib/db/mongodb";
import { UserModel } from "@/lib/db/models/user.model";
import { WalletNonceModel } from "@/lib/db/models/wallet-nonce.model";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { requireSameOrigin } from "@/lib/security/request";
import { walletVerifySchema } from "@/lib/validation/schemas";

export const runtime = "nodejs";

export function POST(request: Request) {
  return apiHandler(async () => {
    requireSameOrigin(request);

    const user = await requireAuthenticatedUser();
    await enforceRateLimit(request, "wallet-verify", 12, 60_000, user._id.toString());
    const parsed = walletVerifySchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      throw new ApiError(400, "Provide a valid wallet signature.", "VALIDATION_ERROR");
    }
    const { nonce, signature } = parsed.data;
    const address = parsed.data.address.toLowerCase();
    if (parsed.data.chainId !== WALLET_CHAIN_ID) {
      throw new ApiError(400, "Switch MetaMask to BNB Smart Chain Testnet.", "WRONG_CHAIN");
    }

    await connectToDatabase();
    const record = await WalletNonceModel.findOne({
      userId: user._id,
      nonceHash: hashWalletNonce(nonce),
      consumedAt: null,
      expiresAt: { $gt: new Date() },
    });

    if (!record || record.address !== address || record.chainId !== WALLET_CHAIN_ID) {
      throw new ApiError(
        400,
        "This verification request expired. Start again.",
        "NONCE_EXPIRED",
      );
    }

    const message = buildWalletMessage({
      domain: record.domain,
      address: record.address,
      chainId: record.chainId,
      nonce,
      issuedAt: record.issuedAt,
      expiresAt: record.expiresAt,
    });

    let recovered: string;
    try {
      recovered = await recoverMessageAddress({ message, signature: signature as `0x${string}` });
    } catch {
      throw new ApiError(400, "That signature couldn't be verified.", "INVALID_SIGNATURE");
    }

    if (recovered.toLowerCase() !== address) {
      throw new ApiError(400, "That signature doesn't match this wallet.", "INVALID_SIGNATURE");
    }

    const consumedAt = new Date();
    const consumed = await WalletNonceModel.findOneAndUpdate(
      { _id: record._id, consumedAt: null, expiresAt: { $gt: consumedAt } },
      { $set: { consumedAt } },
      { new: true },
    );
    if (!consumed) {
      throw new ApiError(400, "This verification request was already used.", "NONCE_USED");
    }

    const verifiedAt = new Date();
    try {
      const updated = await UserModel.findOneAndUpdate(
        {
          _id: user._id,
          $or: [{ walletVerified: { $ne: true } }, { walletAddress: address }],
        },
        {
          $set: {
            walletAddress: address,
            walletVerified: true,
            walletVerifiedAt: verifiedAt,
            walletChainId: WALLET_CHAIN_ID,
            walletProvider: WALLET_PROVIDER,
          },
        },
        { new: true, runValidators: true },
      ).select("_id walletAddress walletVerified walletVerifiedAt walletChainId walletProvider");

      if (!updated) {
        throw new ApiError(
          409,
          "A different wallet is already linked to this account.",
          "WALLET_LOCKED",
        );
      }

      return NextResponse.json({
        wallet: {
          address: getAddress(updated.walletAddress ?? address),
          chainId: updated.walletChainId ?? WALLET_CHAIN_ID,
          provider: updated.walletProvider ?? WALLET_PROVIDER,
          verifiedAt: (updated.walletVerifiedAt ?? verifiedAt).toISOString(),
        },
      });
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new ApiError(
          409,
          "This wallet is already linked to another PAYNIX account.",
          "WALLET_IN_USE",
        );
      }
      throw error;
    }
  });
}
