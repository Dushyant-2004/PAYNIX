import "server-only";
import { createPublicClient, http } from "viem";
import { bscTestnet } from "viem/chains";
import { ApiError } from "@/lib/api/api-error";
import { getEnvironment } from "@/lib/validation/env";

export function getFhevmServerConfig() {
  const environment = getEnvironment();
  if (!environment.FHEVM_CONTRACT_ADDRESS) {
    throw new ApiError(
      503,
      "FHEVM is unavailable until the payroll contract is deployed and configured.",
      "FHEVM_NOT_CONFIGURED",
    );
  }
  return {
    chainId: 97 as const,
    contractAddress: environment.FHEVM_CONTRACT_ADDRESS as `0x${string}`,
    rpcUrl:
      environment.BSC_TESTNET_RPC_URL ??
      "https://bsc-testnet-rpc.publicnode.com",
    keyVerificationRpcUrl:
      environment.SEPOLIA_RPC_URL ??
      "https://ethereum-sepolia-rpc.publicnode.com",
  };
}

export function createBscTestnetClient(rpcUrl: string) {
  return createPublicClient({
    chain: bscTestnet,
    transport: http(rpcUrl, { timeout: 10_000, retryCount: 0 }),
  });
}
