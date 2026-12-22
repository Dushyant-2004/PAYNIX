"use client";

import {
  createPublicClient,
  createWalletClient,
  custom,
  http,
  getAddress,
  type Address,
  type Hex,
} from "viem";
import {
  bscTestnet as viemBscTestnet,
  sepolia as viemSepolia,
} from "viem/chains";
import {
  chunkConfidentialAmounts,
  derivePayrollId,
  deriveRecipientMetadataHash,
  validateConfidentialAmounts,
} from "@/lib/payroll/confidential";
import { confidentialPayrollAbi } from "./config";

type FhevmBrowserConfig = {
  chainId: 97;
  contractAddress: Address;
  rpcUrl: string;
  keyVerificationRpcUrl: string;
};

type BrowserPayrollInput = {
  payrollId: string;
  payrollVersion: number;
  periodStart: string;
  periodEnd: string;
  payDate: string;
  currency: string;
  employeeAddresses: Address[];
  amounts: string[];
};

type InjectedProvider = {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
};

function getInjectedProvider(): InjectedProvider {
  const provider = (window as Window & { ethereum?: InjectedProvider }).ethereum;
  if (!provider) {
    throw new Error("Install or unlock MetaMask to use confidential payroll.");
  }
  return provider;
}

async function createFhevmContext(config: FhevmBrowserConfig) {
  const provider = getInjectedProvider();
  const accounts = (await provider.request({ method: "eth_accounts" })) as string[];
  if (!accounts[0]) {
    throw new Error("Unlock MetaMask and connect the wallet verified for PAYNIX.");
  }
  const account = getAddress(accounts[0]);
  const walletClient = createWalletClient({
    account,
    chain: viemBscTestnet,
    transport: custom(provider),
  });
  const connectedChain = await walletClient.getChainId();
  if (connectedChain !== config.chainId) {
    await walletClient.switchChain({ id: config.chainId });
  }

  const [
    { createFhevmClient, hasFhevmRuntimeConfig, setFhevmRuntimeConfig },
    { bscTestnet, sepolia },
  ] = await Promise.all([
    import("@fhevm/sdk/viem"),
    import("@fhevm/sdk/chains"),
  ]);
  if (!hasFhevmRuntimeConfig()) {
    setFhevmRuntimeConfig({});
  }
  const publicClient = createPublicClient({
    chain: viemBscTestnet,
    transport: http(config.rpcUrl, { timeout: 15_000, retryCount: 0 }),
  });
  const keyVerificationClient = createPublicClient({
    chain: viemSepolia,
    transport: http(config.keyVerificationRpcUrl, {
      timeout: 15_000,
      retryCount: 0,
    }),
  });
  const fhevm = createFhevmClient({
    publicClient,
    chain: bscTestnet,
    options: {
      keyVerification: { chain: sepolia, client: keyVerificationClient },
    },
  });
  return { account, walletClient, publicClient, fhevm };
}

export async function createEncryptedPayrollTransaction(
  config: FhevmBrowserConfig,
  payroll: BrowserPayrollInput,
  expectedEmployerAddress: string,
) {
  const employeeAddresses = payroll.employeeAddresses.map((address) =>
    getAddress(address),
  );
  if (
    employeeAddresses.length !== payroll.amounts.length ||
    new Set(employeeAddresses.map((address) => address.toLowerCase())).size !==
      employeeAddresses.length
  ) {
    throw new Error("Every payroll employee must have a unique wallet address.");
  }
  const { account, walletClient, publicClient, fhevm } =
    await createFhevmContext(config);
  if (account.toLowerCase() !== getAddress(expectedEmployerAddress).toLowerCase()) {
    throw new Error("Connect the BNB Testnet wallet verified for this PAYNIX account.");
  }
  const payrollId = derivePayrollId(payroll.payrollId);
  const metadataHash = deriveRecipientMetadataHash({
    payrollId,
    payrollVersion: payroll.payrollVersion,
    periodStart: payroll.periodStart,
    periodEnd: payroll.periodEnd,
    payDate: payroll.payDate,
    currency: payroll.currency,
    employeeAddresses,
  });
  const amounts = validateConfidentialAmounts(payroll.amounts);
  const intentNonceBytes = crypto.getRandomValues(new Uint8Array(32));
  const intentNonce = `0x${Array.from(intentNonceBytes, (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("")}` as Hex;
  const encryptedAmounts: Hex[] = [];
  const inputProofs: Hex[] = [];

  for (const chunk of chunkConfidentialAmounts(amounts)) {
    const result = await fhevm.encryptValues({
      values: chunk.map((value) => ({ type: "uint128", value })),
      contractAddress: config.contractAddress,
      userAddress: account,
    });
    encryptedAmounts.push(...result.encryptedValues);
    inputProofs.push(result.inputProof);
  }

  const transactionHash = await walletClient.writeContract({
    address: config.contractAddress,
    abi: confidentialPayrollAbi,
    functionName: "recordPayrollCommitment",
    args: [
      payrollId,
      BigInt(payroll.payrollVersion),
      intentNonce,
      metadataHash,
      employeeAddresses,
      encryptedAmounts,
      inputProofs,
    ],
  });
  const receipt = await publicClient.waitForTransactionReceipt({
    hash: transactionHash,
    timeout: 180_000,
  });
  if (receipt.status !== "success") {
    throw new Error("The encrypted payroll transaction failed on chain.");
  }

  return {
    transactionHash,
    payrollVersion: payroll.payrollVersion,
    intentNonce,
    recipientMetadataHash: metadataHash,
  };
}

export async function decryptPayrollAmount(
  config: FhevmBrowserConfig,
  input: {
    handle: Hex;
    contractAddress: Address;
    ownerAddress: Address;
  },
  expectedWalletAddress: string,
) {
  const { account, walletClient, fhevm } = await createFhevmContext(config);
  if (account.toLowerCase() !== getAddress(expectedWalletAddress).toLowerCase()) {
    throw new Error("Connect the wallet verified for this PAYNIX account.");
  }
  if (account.toLowerCase() !== getAddress(input.ownerAddress).toLowerCase()) {
    throw new Error("The encrypted amount is not owned by the connected wallet.");
  }
  const transportKeyPair = await fhevm.generateTransportKeyPair();
  const signedPermit = await fhevm.signLegacyDecryptionPermit({
    contractAddresses: [input.contractAddress],
    startTimestamp: Math.floor(Date.now() / 1000),
    durationSeconds: 86_400,
    signerAddress: account,
    signer: walletClient,
    transportKeyPair,
  });
  const values = await fhevm.decryptValuesFromPairs({
    pairs: [
      {
        encryptedValue: input.handle,
        contractAddress: input.contractAddress,
      },
    ],
    transportKeyPair,
    signedPermit,
  });
  const value = values[0]?.value;
  if (typeof value !== "bigint") {
    throw new Error("The decrypted payroll amount has an unexpected type.");
  }
  const whole = value / 100_000_000n;
  const fraction = (value % 100_000_000n)
    .toString()
    .padStart(8, "0")
    .replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole.toString();
}
