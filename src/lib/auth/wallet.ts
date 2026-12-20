import "server-only";
import { createHash } from "node:crypto";
import { getEnvironment } from "@/lib/validation/env";

export const WALLET_CHAIN_ID = 97;
export const WALLET_CHAIN_NAME = "BNB Smart Chain Testnet";
export const WALLET_PROVIDER = "MetaMask";
export const WALLET_NONCE_TTL_MS = 5 * 60 * 1000;
export const WALLET_IN_USE_MESSAGE =
  "Wallet has been connected to other mail account. You cannot connect to this wallet. Use another wallet to proceed.";

export function hashWalletNonce(nonce: string) {
  const { SESSION_SECRET } = getEnvironment();
  return createHash("sha256")
    .update(`${SESSION_SECRET}:wallet:${nonce}`)
    .digest("hex");
}

export function buildWalletMessage(input: {
  domain: string;
  address: string;
  chainId: number;
  nonce: string;
  issuedAt: Date;
  expiresAt: Date;
}) {
  return [
    "PAYNIX wallet verification",
    "",
    `Domain: ${input.domain}`,
    `Wallet: ${input.address}`,
    `Chain ID: ${input.chainId} (${WALLET_CHAIN_NAME})`,
    `Nonce: ${input.nonce}`,
    `Issued At: ${input.issuedAt.toISOString()}`,
    `Expiration Time: ${input.expiresAt.toISOString()}`,
    "",
    "Signing proves you own this wallet. It does not send a transaction, cost gas, or share your private keys.",
  ].join("\n");
}
